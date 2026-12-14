import { NextResponse, type NextRequest } from "next/server";
import { tenantCollection } from "@/lib/firebase/tenant-scope";
import { requireAdmin } from "@/lib/firebase/require-admin";
import { getUnreadStoreNotificationSummary } from "@/lib/firebase/repositories/store-notifications";
import { getUnreadContactCount } from "@/lib/firebase/repositories/contact-submissions";
import { adminDb } from "@/lib/firebase/admin";

export const dynamic = "force-dynamic";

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
export async function GET(req: NextRequest) {
  try {
    // Admin-only: without this anyone could list a store's pending order IDs. A missing/
    // invalid session throws (redirect) and lands in the catch -> empty result.
    const decoded = await requireAdmin();
    const knownOrderSig = req.nextUrl.searchParams.get("os");
    const knownNoteCount = req.nextUrl.searchParams.get("nc");
    const ordersCol = await tenantCollection("orders");
    const pending = ordersCol.where("orderStatus", "==", "pending");
    // The session's own tenant - requireAdmin() already checked it matches this host's store.
    const unreadNotes = adminDb()
      .collection("stores")
      .doc(decoded.tenantId)
      .collection("notifications")
      .where("read", "==", false);

    const [pendingCount, newestId, noteCount, messages] = await Promise.all([
      pending.count().get().then((s) => s.data().count),
      pending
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
      getUnreadContactCount(adminDb(), decoded.tenantId).catch(() => 0),
    ]);

    const pendingSig = newestId === null ? "" : `${pendingCount}:${newestId}`;
    const pendingIds =
      pendingSig && knownOrderSig === pendingSig
        ? undefined
        : pendingCount === 0
        ? []
        : (await pending.select().get()).docs.map((d) => d.id);

    const notifications =
      knownNoteCount !== null && Number(knownNoteCount) === noteCount
        ? { count: noteCount }
        : noteCount === 0
        ? { count: 0, items: [] }
        : {
            count: noteCount,
            items: (await getUnreadStoreNotificationSummary(decoded.tenantId).catch(() => ({ items: [] }))).items,
          };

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
