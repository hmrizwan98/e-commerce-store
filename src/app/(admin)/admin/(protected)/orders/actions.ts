"use server";

import { revalidatePath } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { tenantCollection } from "@/lib/firebase/tenant-scope";
import { requireAdmin } from "@/lib/firebase/require-admin";
import { stripUndefined } from "@/lib/firebase/repositories/utils";
import { getOrderById } from "@/lib/firebase/repositories/orders";
import { logOrderActivity } from "@/lib/firebase/repositories/order-activity-logs";
import {
  OrderStateConflictError,
  commitOrderStatusChange,
  getCodFulfillmentBlock,
  getVerificationRefs,
  isCodVerificationPending,
} from "@/lib/firebase/repositories/order-verifications";
import { queueInvoice, queuePackingSlip, queueShippingLabel } from "@/lib/firebase/services/order-document-service";
import { queueOrderExport } from "@/lib/firebase/services/order-bulk-service";
import { recordPaymentRecognized, recordPaymentReversed, recordRefund } from "@/lib/finance/commission-service";
import { requireCurrentTenant } from "@/lib/tenant/current";
import { getPlatformBaseUrl } from "@/lib/platform/base-url";
import { getReliableStorefrontUrl } from "@/lib/platform/tenant-url";
import { ALLOWED_ORDER_STATUS_TRANSITIONS } from "@/lib/orders/order-status-transitions";
import type { Order, OrderStatus, PaymentStatus, ReturnStatus } from "@/types/order";import type { OrderVerificationDecision } from "@/types/order-verification";
import type { OrderDocumentType } from "@/types/order-document";

/** COD Order Verification: cancelling through the existing controls (status dropdown or
 * Cancel box) is the admin's decision too - it's recorded on a still-pending verification
 * in the SAME transaction as the order write (see commitOrderStatusChange()). */
function statusDrivenRejection(adminUid: string, reason?: string): OrderVerificationDecision {
  return {
    decision: "rejected",
    reason: reason?.trim() || "Cancelled via order status",
    source: "order_status",
    decisionBy: adminUid,
    decisionAt: Date.now(),
  };
}

/** Returned (not thrown) by the order actions COD verification gates: Next.js replaces a
 * thrown Server Action error's message with a generic one in production. */
export type OrderActionResult = { ok: true } | { ok: false; error: string };

/** A message that is safe to show the admin as-is. Anything else is logged and replaced
 * with a generic message, so raw server/Firebase errors never reach the UI. */
class OrderActionError extends Error {}

async function runOrderAction(label: string, fn: () => Promise<void>): Promise<OrderActionResult> {
  try {
    await fn();
    return { ok: true };
  } catch (err) {
    if (err instanceof OrderActionError || err instanceof OrderStateConflictError) {
      return { ok: false, error: err.message };
    }
    console.error(`[${label}] failed`, err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/** Blocks a fulfillment step (status advance, shipment/courier details, packing slip/
 * shipping label) until a COD order is approved in the Order Verification card. */
async function assertCodFulfillmentAllowed(order: Order): Promise<void> {
  const blocked = await getCodFulfillmentBlock(order);
  if (blocked) throw new OrderActionError(blocked);
}

const COD_CANCEL_REASON_REQUIRED = "A cancellation reason is required for COD orders awaiting verification.";

async function requireOrder(id: string): Promise<Order> {
  const order = await getOrderById(id);
  if (!order) throw new OrderActionError("Order not found.");
  return order;
}

export async function updateOrderStatus(id: string, status: OrderStatus, note?: string): Promise<OrderActionResult> {
  const decoded = await requireAdmin();
  return runOrderAction("updateOrderStatus", async () => {
    const order = await requireOrder(id);

    const currentStatus = order.orderStatus;
    if (currentStatus === status) {
      return;
    }

    const allowedNext = ALLOWED_ORDER_STATUS_TRANSITIONS[currentStatus] || [];
    if (!allowedNext.includes(status)) {
      throw new OrderActionError(`Cannot transition order status from "${currentStatus}" to "${status}".`);
    }

    if (status !== "cancelled") await assertCodFulfillmentAllowed(order);
    else if (!note?.trim() && (await isCodVerificationPending(order))) throw new OrderActionError(COD_CANCEL_REASON_REQUIRED);

    const { verificationDecided } = await commitOrderStatusChange(await getVerificationRefs(), id, {
      expectedStatus: currentStatus,
      orderUpdate: {
        orderStatus: status,
        statusHistory: FieldValue.arrayUnion({ status, at: Date.now(), note: note ?? null }),
        updatedAt: FieldValue.serverTimestamp(),
      },
      decision: status === "cancelled" ? statusDrivenRejection(decoded.uid, note) : undefined,
    });
    await logOrderActivity(id, "status_changed", decoded.uid, { status });
    if (verificationDecided) {
      await logOrderActivity(id, "verification_rejected", decoded.uid, { source: "order_status" });
    }

    // Layer 1 — COD delivery auto-lock: when admin marks a COD order as "delivered",
    // cash has been physically collected. Auto-record payment so commission is locked in
    // the ledger even if the admin never manually marks paymentStatus = "paid".
    if (status === "delivered" && order.paymentMethod === "cod") {
      const tenant = await requireCurrentTenant();
      try {
        const { created } = await recordPaymentRecognized({ storeId: tenant.id, orderId: id, actorUid: decoded.uid });
        if (created) {
          // Also flip paymentStatus to "paid" so the UI reflects the change.
          const col2 = await tenantCollection("orders");
          const now2 = Date.now();
          await col2.doc(id).update({
            paymentStatus: "paid" satisfies PaymentStatus,
            paymentStatusHistory: FieldValue.arrayUnion({ status: "paid", at: now2, note: "Auto-recorded on COD delivery" }),
            updatedAt: FieldValue.serverTimestamp(),
          });
          await logOrderActivity(id, "payment_status_changed", decoded.uid, { status: "paid", note: "auto-cod-delivery-lock" });
        }
      } catch (err) {
        // Commission lock is best-effort — a ledger failure must NOT block the status update.
        console.error("[commission] COD delivery auto-lock failed", err);
      }
    }

    // Trigger WhatsApp notification for status transition
    try {
      const { sendWhatsAppNotification } = await import("@/lib/notifications/whatsapp-service");
      const { getNotificationsSettings } = await import("@/lib/firebase/repositories/site-settings");
      // Settings -> Notifications -> WhatsApp Alerts (off by default). Without a platform
      // gateway nothing is sent automatically either way.
      const waEnabled = (await getNotificationsSettings()).whatsapp.enabled === true;
      if (status === "confirmed") {
        await sendWhatsAppNotification("ORDER_CONFIRMED", order, undefined, null, { enabled: waEnabled });
      } else if (status === "shipped" || status === "packed") {
        // The store's real storefront (custom domain or {slug}.webriiz.com) for the tracking link.
        const tenant = await requireCurrentTenant();
        const storefrontUrl = getReliableStorefrontUrl(tenant, getPlatformBaseUrl());

        // Auto-book shipment with configured courier (best-effort — never blocks status update).
        if (status === "shipped") {
          try {
            const { bookOrderWithCourier } = await import("@/lib/courier/courier-service");
            const { getShippingSettings } = await import("@/lib/firebase/repositories/site-settings");
            const shippingCfg = await getShippingSettings();
            if (shippingCfg.courier?.autoBookOnShip && shippingCfg.courier.provider !== "none") {
              const booking = await bookOrderWithCourier(id, tenant.id);
              if (booking) {
                const col2 = await tenantCollection("orders");
                await col2.doc(id).update({
                  trackingNumber: booking.trackingNumber,
                  courierName: booking.courierName,
                  updatedAt: FieldValue.serverTimestamp(),
                });
                await logOrderActivity(id, "shipment_updated", decoded.uid, {
                  field: "auto-courier-booking",
                  courier: booking.courierName,
                  trackingNumber: booking.trackingNumber,
                });
              }
            }
          } catch (courierErr) {
            console.error("[courier] auto-book on ship failed", courierErr);
          }
        }

        await sendWhatsAppNotification("ORDER_DISPATCHED", order, undefined, storefrontUrl, { enabled: waEnabled });
      } else if (status === "delivered") {
        // Pass storefrontUrl so the delivery-confirmation link can be built (Layer 3).
        const storefrontUrl = getReliableStorefrontUrl(await requireCurrentTenant(), getPlatformBaseUrl());
        await sendWhatsAppNotification("ORDER_DELIVERED", order, undefined, storefrontUrl, { enabled: waEnabled });
      }
    } catch (err) {
      console.error("[WhatsApp Status Update Trigger Error]:", err);
    }

    revalidatePath("/admin/orders");
    revalidatePath(`/admin/orders/${id}`);
  });
}

export async function updatePaymentStatus(id: string, status: PaymentStatus, note?: string): Promise<void> {
  const decoded = await requireAdmin();
  const order = await getOrderById(id);
  if (!order) throw new Error("Order not found.");

  if (order.paymentStatus === status) {
    return;
  }

  const col = await tenantCollection("orders");
  const now = Date.now();
  await col
    .doc(id)
    .update({
      paymentStatus: status,
      paymentStatusHistory: FieldValue.arrayUnion({ status, at: now, note: note ?? null }),
      updatedAt: FieldValue.serverTimestamp(),
    });
  await logOrderActivity(id, "payment_status_changed", decoded.uid, { status });

  // Finance ledger (src/lib/finance/commission-service.ts) - idempotent and computed on the
  // server from the stored order total + the store's Super-Admin-controlled commission
  // policy (snapshotted on the entry). Marking paid twice never double counts; moving
  // away from paid reverses the recognised payment. A ledger failure is logged and shows
  // up in Super Admin's reconciliation - it never undoes the order update above.
  const tenant = await requireCurrentTenant();
  try {
    if (status === "paid") {
      await recordPaymentRecognized({ storeId: tenant.id, orderId: id, actorUid: decoded.uid });
    } else if (order.paymentStatus === "paid" && status === "refunded") {
      await recordRefund({ storeId: tenant.id, orderId: id, amount: order.total, actorUid: decoded.uid, note: note ?? "Payment status set to refunded" });
    } else if (order.paymentStatus === "paid") {
      await recordPaymentReversed({ storeId: tenant.id, orderId: id, actorUid: decoded.uid, note: note ?? `Payment status changed to ${status}` });
    }
  } catch (err) {
    console.error(`[ledger] payment status ${order.paymentStatus} -> ${status} for order ${id} not recorded`, err);
  }

  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${id}`);
}

export async function setTrackingNumber(id: string, trackingNumber: string): Promise<OrderActionResult> {
  const decoded = await requireAdmin();
  return runOrderAction("setTrackingNumber", async () => {
    await assertCodFulfillmentAllowed(await requireOrder(id));
    const col = await tenantCollection("orders");
    await col
      .doc(id)
      .update({ trackingNumber, updatedAt: FieldValue.serverTimestamp() });
    await logOrderActivity(id, "shipment_updated", decoded.uid, { field: "trackingNumber" });
    revalidatePath(`/admin/orders/${id}`);
  });
}

// Shipment Information: courier name, tracking number, tracking URL, tracking mode + dispatch/delivery dates.
export async function setShipmentDetails(
  id: string,
  details: {
    courierName?: string;
    trackingNumber?: string;
    trackingUrl?: string;
    trackingMode?: "external" | "in_house";
    dispatchDate?: number;
    deliveryDate?: number;
  }
): Promise<OrderActionResult> {
  const decoded = await requireAdmin();
  return runOrderAction("setShipmentDetails", async () => {
    await assertCodFulfillmentAllowed(await requireOrder(id));
    const col = await tenantCollection("orders");
    await col.doc(id).update({
      ...stripUndefined(details),
      updatedAt: FieldValue.serverTimestamp(),
    });
    await logOrderActivity(id, "shipment_updated", decoded.uid, { field: "shipmentDetails" });
    revalidatePath(`/admin/orders/${id}`);
  });
}

export async function addInternalNote(id: string, text: string): Promise<void> {
  const decoded = await requireAdmin();
  const col = await tenantCollection("orders");
  await col.doc(id).update({
    internalNotes: FieldValue.arrayUnion({ text, authorUid: decoded.uid, at: Date.now() }),
    updatedAt: FieldValue.serverTimestamp(),
  });
  await logOrderActivity(id, "note_added", decoded.uid, { audience: "internal" });
  revalidatePath(`/admin/orders/${id}`);
}

export async function addCustomerNote(id: string, text: string): Promise<void> {
  const decoded = await requireAdmin();
  const col = await tenantCollection("orders");
  await col.doc(id).update({
    customerNotes: FieldValue.arrayUnion({ text, authorUid: decoded.uid, at: Date.now() }),
    updatedAt: FieldValue.serverTimestamp(),
  });
  await logOrderActivity(id, "note_added", decoded.uid, { audience: "customer" });
  revalidatePath(`/admin/orders/${id}`);
}

// Cancellation Workflow - order-side state only. Stock is never restored here:
// the decrement happens inside Checkout's createGuestOrder transaction, and
// symmetrically restoring it would mean this module writes to products/variants
// docs, taking on Inventory's write-responsibility rather than just avoiding its
// files. Adjust stock manually via the Inventory page if a cancellation warrants it.
export async function cancelOrder(id: string, reason: string): Promise<OrderActionResult> {
  const decoded = await requireAdmin();
  return runOrderAction("cancelOrder", async () => {
    const order = await requireOrder(id);
    if (order.orderStatus === "cancelled") throw new OrderActionError("This order is already cancelled.");
    if (order.orderStatus === "delivered") throw new OrderActionError("A delivered order cannot be cancelled.");
    if (!reason?.trim() && (await isCodVerificationPending(order))) throw new OrderActionError(COD_CANCEL_REASON_REQUIRED);

    const now = Date.now();
    const { verificationDecided } = await commitOrderStatusChange(await getVerificationRefs(), id, {
      expectedStatus: order.orderStatus,
      orderUpdate: {
        orderStatus: "cancelled" satisfies OrderStatus,
        cancellationReason: reason,
        cancelledAt: now,
        cancelledBy: decoded.uid,
        statusHistory: FieldValue.arrayUnion({ status: "cancelled", at: now, note: reason }),
        updatedAt: FieldValue.serverTimestamp(),
      },
      decision: statusDrivenRejection(decoded.uid, reason),
    });
    await logOrderActivity(id, "cancelled", decoded.uid, { reason });
    if (verificationDecided) {
      await logOrderActivity(id, "verification_rejected", decoded.uid, { source: "order_status" });
    }
    revalidatePath("/admin/orders");
    revalidatePath(`/admin/orders/${id}`);
  });
}

// Refund Workflow - order-side state only, same no-stock-touch rationale as
// cancelOrder above. No payment gateway integration exists in this codebase to call.
export async function initiateRefund(id: string, amount: number, reason: string): Promise<void> {
  const decoded = await requireAdmin();
  const order = await getOrderById(id);
  if (!order) throw new Error("Order not found.");
  if (!(amount > 0) || amount > order.total) {
    throw new Error("Refund amount must be greater than 0 and no more than the order total.");
  }

  const now = Date.now();
  const col = await tenantCollection("orders");
  await col.doc(id).update({
    paymentStatus: "refunded" satisfies PaymentStatus,
    refundReason: reason,
    refundAmount: amount,
    refundedAt: now,
    refundedBy: decoded.uid,
    paymentStatusHistory: FieldValue.arrayUnion({ status: "refunded", at: now, note: reason }),
    updatedAt: FieldValue.serverTimestamp(),
  });
  await logOrderActivity(id, "refund_issued", decoded.uid, { amount: String(amount) });

  // Only money that was actually recognised can be refunded in the ledger (capped, with
  // proportional commission returned) - see recordRefund().
  const tenant = await requireCurrentTenant();
  try {
    await recordRefund({ storeId: tenant.id, orderId: id, amount, actorUid: decoded.uid, note: reason });
  } catch (err) {
    console.error(`[ledger] refund for order ${id} not recorded`, err);
  }

  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${id}`);
}

// Return Workflow
export async function updateReturnStatus(id: string, status: ReturnStatus, note?: string): Promise<void> {
  const decoded = await requireAdmin();
  const now = Date.now();
  const col = await tenantCollection("orders");
  await col.doc(id).update({
    returnStatus: status,
    returnStatusHistory: FieldValue.arrayUnion({ status, at: now, note: note ?? null }),
    ...(status === "requested" ? { returnRequestedAt: now } : {}),
    ...(status === "rejected" || status === "completed" ? { returnResolvedAt: now, returnResolvedBy: decoded.uid } : {}),
    updatedAt: FieldValue.serverTimestamp(),
  });
  await logOrderActivity(id, "return_updated", decoded.uid, { status });

  // Layer 2b — Notify Super Admin whenever a return is marked completed so they can verify
  // the admin isn't fraudulently suppressing commission by routing real deliveries as returns.
  if (status === "completed" || status === "approved") {
    try {
      const { createSuperAdminNotification } = await import("@/lib/firebase/repositories/superadmin-notifications");
      const tenant = await requireCurrentTenant();
      const order = await getOrderById(id);
      await createSuperAdminNotification({
        type: "return_completed",
        storeId: tenant.id,
        storeName: tenant.name ?? tenant.id,
        title: `Return ${status} on order #${order?.orderNumber ?? id}`,
        detail: note ?? "No reason provided",
        refId: id,
        href: `/${tenant.id}/edit?tab=Finance`,
      });
    } catch (err) {
      console.error("[commission] return notification to super admin failed", err);
    }
  }

  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${id}`);
}

// Invoice / Packing Slip / Shipping Label Architecture - queues a record only,
// no PDF rendering engine exists yet (see order-document-service.ts). The
// existing "Print invoice" window.print() button is untouched.
export async function requestOrderDocument(
  id: string,
  type: OrderDocumentType,
  note?: string
): Promise<OrderActionResult> {
  const decoded = await requireAdmin();
  return runOrderAction("requestOrderDocument", async () => {
    if (type !== "invoice") await assertCodFulfillmentAllowed(await requireOrder(id));
    if (type === "invoice") await queueInvoice(id, note);
    else if (type === "packing_slip") await queuePackingSlip(id, note);
    else await queueShippingLabel(id, note);
    await logOrderActivity(id, "document_queued", decoded.uid, { type });
    revalidatePath(`/admin/orders/${id}`);
  });
}

// Order Export Architecture - queues a record only, no CSV engine exists yet
// (see order-bulk-service.ts). Store-wide, not tied to a single order, so
// (like the Product module's bulk export) it isn't written to the per-order
// activity log - the OrderBulkOperation record itself is the history.
export async function requestOrderExport(note?: string): Promise<void> {
  await requireAdmin();
  await queueOrderExport(note);
  revalidatePath("/admin/orders/export");
}
