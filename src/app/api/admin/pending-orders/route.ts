import { NextResponse } from "next/server";
import { tenantCollection } from "@/lib/firebase/tenant-scope";
import { requireAdmin } from "@/lib/firebase/require-admin";
import { getUnreadStoreNotificationSummary } from "@/lib/firebase/repositories/store-notifications";
import { getUnreadContactCount } from "@/lib/firebase/repositories/contact-submissions";
import { adminDb } from "@/lib/firebase/admin";

export const dynamic = "force-dynamic";

const EMPTY = { pendingCount: 0, pendingIds: [], notifications: { count: 0, items: [] }, messages: { count: 0 } };

/** The Store Admin shell's single poll: pending order ids (new-order chime + Orders badge),
 * unread store notifications (bell badge + chime) and unread contact messages (Messages
 * badge + "new message" toast) - one request instead of three. */
export async function GET() {
  try {
    // Admin-only: without this anyone could list a store's pending order IDs. A missing/
    // invalid session throws (redirect) and lands in the catch -> empty result.
    const decoded = await requireAdmin();
    const ordersCol = await tenantCollection("orders");
    const [snap, notifications, messages] = await Promise.all([
      ordersCol.where("orderStatus", "==", "pending").select("orderNumber").get(),
      // The session's own tenant - requireAdmin() already checked it matches this host's store.
      getUnreadStoreNotificationSummary(decoded.tenantId).catch(() => ({ count: 0, items: [] })),
      getUnreadContactCount(adminDb(), decoded.tenantId).catch(() => 0),
    ]);
    const pendingIds = snap.docs.map((d) => d.id);

    return NextResponse.json({
      pendingCount: pendingIds.length,
      pendingIds,
      notifications,
      messages: { count: messages },
    });
  } catch {
    return NextResponse.json(EMPTY, { status: 200 });
  }
}
