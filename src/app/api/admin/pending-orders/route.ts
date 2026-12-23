import { NextResponse, type NextRequest } from "next/server";
import { tenantCollection } from "@/lib/firebase/tenant-scope";
import { getCurrentTenant } from "@/lib/tenant/current";
import { isCatalogueStore } from "@/lib/store-mode/store-mode";
import { requireAdmin } from "@/lib/firebase/require-admin";
import { getUnreadStoreNotificationSummary } from "@/lib/firebase/repositories/store-notifications";
import { getUnreadContactCount } from "@/lib/firebase/repositories/contact-submissions";
import { adminDb } from "@/lib/firebase/admin";
import { adminCached } from "@/lib/cache/admin-cache";

export const dynamic = "force-dynamic";

/** Newest pending orders whose ids the badge/chime track (a backlog of 500 pending orders no
 * longer costs 500 reads per change). pendingCount stays the exact total. */
const PENDING_IDS_CAP = 100;

const EMPTY = {
  pendingCount: 0,
  pendingSig: "",
  pendingIds: [],
  notifications: { count: 0, items: [] },
  messages: { count: 0 },
};

/**
 * The Store Admin shell's single poll (while the tab is visible): pending order ids (new-order
 * chime + Orders badge), unread store notifications (bell) and unread contact messages.
 *
 * Firestore cost matters here - the free plan is 50k reads/day shared by ALL stores, and this
 * runs all day in every open admin tab. It used to read every pending order + up to 20
 * notifications on every poll. The steady state is now ~4 reads:
 * - pending orders: count() + the newest pending id = a signature. The client sends back the
 *   signature it has (?os=); the ids are only re-read when it differs.
 * - notifications: count() of unread; the (max 20) items are only re-read when the client's
 *   known count (?nc=) differs.
 * - messages: count() only.
 * An omitted `pendingIds` / `notifications.items` means "unchanged - keep what you have".
 */
/**
 * Order + notification facts, kept in the Store Admin cache (admin-cache.ts): the Firestore
 * write hook clears it the moment any order or store notification is written, so a new order
 * still chimes on the next poll - but polls in between (every open admin tab, every 30 s)
 * cost no reads. Unread messages stay a live count() (they live in a root collection).
 */
const getPendingFacts = adminCached("pollPendingFacts", async () => {
  // Catalogue websites take no orders - don't spend reads looking for pending ones.
  const catalogue = isCatalogueStore(await getCurrentTenant());
  const pending = (await tenantCollection("orders")).where("orderStatus", "==", "pending");
  const unreadNotes = (await tenantCollection("notifications")).where("read", "==", false);
  const [pendingCount, newestId, noteCount] = await Promise.all([
    catalogue ? Promise.resolve(0) : pending.count().get().then((s) => s.data().count),
    catalogue ? Promise.resolve("") : pending
      .orderBy("createdAt", "desc")
      .limit(1)
      .select()
      .get()
      .then((s) => s.docs[0]?.id ?? "")
      // Composite index (orderStatus + createdAt desc) missing -> treat as "changed" every time.
      .catch(() => null),
    unreadNotes
      .count()
      .get()
      .then((s) => s.data().count)
      .catch(() => 0),
  ]);
  return { pendingCount, newestId, noteCount };
});

const getPendingIds = adminCached("pollPendingIds", async () => {
  const pending = (await tenantCollection("orders")).where("orderStatus", "==", "pending");
  const snap = await pending
    .orderBy("createdAt", "desc")
    .limit(PENDING_IDS_CAP)
    .select()
    .get()
    // Index (orderStatus + createdAt desc) missing -> still capped, any order.
    .catch(() => pending.limit(PENDING_IDS_CAP).select().get());
  return snap.docs.map((d) => d.id);
});

const getUnreadNotes = adminCached("pollUnreadNotes", (storeId: string) =>
  getUnreadStoreNotificationSummary(storeId).catch(() => ({ count: 0, items: [] as { id: string; title: string }[] }))
);

export async function GET(req: NextRequest) {
  try {
    // Admin-only: without this anyone could list a store's pending order IDs. A missing/
    // invalid session throws (redirect) and lands in the catch -> empty result.
    const decoded = await requireAdmin();
    const knownOrderSig = req.nextUrl.searchParams.get("os");
    const knownNoteCount = req.nextUrl.searchParams.get("nc");

    // requireAdmin() already checked the session's store is this host's store.
    const [{ pendingCount, newestId, noteCount }, messages] = await Promise.all([
      getPendingFacts(),
      getUnreadContactCount(adminDb(), decoded.tenantId).catch(() => 0),
    ]);

    const pendingSig = newestId === null ? "" : `${pendingCount}:${newestId}`;
    const pendingIds =
      pendingSig && knownOrderSig === pendingSig ? undefined : pendingCount === 0 ? [] : await getPendingIds();

    const notifications =
      knownNoteCount !== null && Number(knownNoteCount) === noteCount
        ? { count: noteCount }
        : noteCount === 0
        ? { count: 0, items: [] }
        : { count: noteCount, items: (await getUnreadNotes(decoded.tenantId)).items };

    return NextResponse.json({
      pendingCount,
      pendingSig,
      pendingIds,
      notifications,
      messages: { count: messages },
    });
  } catch {
    return NextResponse.json(EMPTY, { status: 200 });
  }
}
