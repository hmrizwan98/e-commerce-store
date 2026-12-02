import "server-only";
import { FieldValue, type DocumentReference } from "firebase-admin/firestore";
import { HhcApiError, type HhcClient } from "./hhc-client";
import { recordPaymentRecognized } from "@/lib/finance/commission-service";
import {
  buildHhcOrderPayload,
  isFinalHhcStatus,
  selectionKey,
  type HhcOrderChoices,
  type HhcOrderLine,
  type HhcOrderStatus,
  type SupplierLink,
} from "./hhc-data";

/**
 * Sending store orders to HHC and following them (Phase 3/4).
 *
 * State lives in the server-only stores/{id}/hhcOrders/{orderId} doc (HHC order number, the
 * store's HHC cost/profit, decisions) - never on the order doc, which other pages render. Only
 * the courier tracking number/courier name are copied onto the order (as the store would type
 * them), so the existing order page and customer tracking page show them.
 *
 * Sending is deliberately manual and guarded: the order must be confirmed first (HHC charges for
 * returned parcels), a transaction lock stops double sends, and a send whose outcome is unknown
 * (timeout / HHC 5xx) is never retried automatically - a person checks HHC first.
 */

type Rec = Record<string, unknown>;
const hhcOrdersCol = (store: DocumentReference) => store.collection("hhcOrders");
const SENDABLE_STATUSES = new Set(["confirmed", "processing", "packed"]);
const STALE_SENDING_MS = 2 * 60 * 1000;

export type HhcFulfilmentStatus = "sending" | "sent" | "failed" | "unknown";

export interface HhcFulfilment {
  orderId: string;
  orderNumber: string;
  status: HhcFulfilmentStatus;
  hhcOrderId?: number;
  error?: string;
  sellPrice?: number;
  paymentMethod?: "cod" | "ap";
  destinationCity?: string;
  cityName?: string;
  bpId?: number;
  shipmentType?: 1 | 2;
  lines?: HhcOrderLine[];
  startedAt?: number;
  sentAt?: number;
  sentBy?: string;
  hhc?: (Omit<HhcOrderStatus, "id"> & { syncedAt: number }) | null;
  final?: boolean;
  rcpDecision?: { decision: "reattempt" | "return"; reason: string; at: number; by: string } | null;
  /** HHC reports something the store must handle by hand (return, cancellation, on hold). */
  attention?: string | null;
  /**
   * The order also has the store's OWN products (shipped separately by the store). HHC's status
   * and tracking then describe only the HHC parcel, so they are shown on the HHC card but never
   * applied to the order itself.
   */
  mixed?: boolean;
}

export interface HhcOrderItemView {
  index: number;
  name: string;
  quantity: number;
  lineTotal: number;
  hhcProductId: number;
  options: { id: number; label: string }[];
  /** Resolved on the server from the variant / SKU; undefined when the admin must choose. */
  selectedVariationId?: number;
}

export interface HhcOrderView {
  orderId: string;
  orderNumber: string;
  /** null = can be sent now; otherwise why not. */
  blockedReason: string | null;
  items: HhcOrderItemView[];
  ownItems: { name: string; quantity: number }[];
  defaults: { fullName: string; phone: string; address: string; cityText: string; sellPrice: number; paymentMethod: "cod" | "ap" };
  fulfilment: HhcFulfilment | null;
}

const optionLabel = (key: string) => key.split("|").map((p) => p.replace("=", ": ")).join(", ");
const str = (v: unknown) => (typeof v === "string" ? v : "");
const numOr = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);

async function loadLinks(store: DocumentReference, productIds: string[]): Promise<Map<string, SupplierLink>> {
  const ids = Array.from(new Set(productIds.filter(Boolean)));
  const out = new Map<string, SupplierLink>();
  for (let i = 0; i < ids.length; i += 30) {
    const snap = await store.collection("supplierLinks").where("productId", "in", ids.slice(i, i + 30)).get();
    for (const d of snap.docs) {
      const l = d.data() as SupplierLink & { status?: string };
      if (l.status === "linked") out.set(l.productId, l);
    }
  }
  return out;
}

/** True when the order also has products the store ships itself (not every item is a linked HHC product). */
async function orderHasOwnItems(store: DocumentReference, orderId: string): Promise<boolean> {
  const order = (await store.collection("orders").doc(orderId).get()).data() as Rec | undefined;
  const items = Array.isArray(order?.items) ? (order!.items as Rec[]) : [];
  if (!items.length) return false;
  const links = await loadLinks(store, items.map((i) => str(i.productId)));
  return items.some((i) => !links.has(str(i.productId)));
}

/** A send interrupted mid-way (server stopped) has an unknown outcome - treat it like "unknown". */
function effective(f: HhcFulfilment | undefined): HhcFulfilment | undefined {
  if (f?.status === "sending" && Date.now() - (f.startedAt ?? 0) >= STALE_SENDING_MS) {
    return { ...f, status: "unknown", error: f.error || "the send was interrupted" };
  }
  return f;
}

export async function getHhcFulfilment(store: DocumentReference, orderId: string): Promise<HhcFulfilment | null> {
  const snap = await hhcOrdersCol(store).doc(orderId).get();
  return snap.exists ? effective(snap.data() as HhcFulfilment) ?? null : null;
}

/** Everything the order page's "Send to HHC" card needs, resolved on the server. Null when the order has no HHC items. */
export async function getHhcOrderView(store: DocumentReference, orderId: string): Promise<HhcOrderView | null> {
  const orderSnap = await store.collection("orders").doc(orderId).get();
  if (!orderSnap.exists) return null;
  const order = orderSnap.data() as Rec;
  const rawItems = Array.isArray(order.items) ? (order.items as Rec[]) : [];
  const links = await loadLinks(store, rawItems.map((i) => str(i.productId)));
  if (!links.size) return null;

  const items: HhcOrderItemView[] = [];
  const ownItems: { name: string; quantity: number }[] = [];
  for (let index = 0; index < rawItems.length; index++) {
    const it = rawItems[index];
    const link = links.get(str(it.productId));
    const quantity = Math.max(1, Math.floor(numOr(it.quantity, 1)));
    if (!link) {
      ownItems.push({ name: str(it.name), quantity });
      continue;
    }
    const entries = Object.entries(link.variations ?? {});
    const options = entries.map(([key, v]) => ({ id: v.id, label: optionLabel(key) }));
    let selectedVariationId: number | undefined;
    if (link.hhcType === "variable" && entries.length) {
      const variantId = str(it.variantId);
      if (variantId) {
        const v = await store.collection("products").doc(link.productId).collection("variants").doc(variantId).get();
        const sel = (v.data()?.attributeSelections ?? null) as Record<string, string> | null;
        if (sel) selectedVariationId = link.variations[selectionKey(sel)]?.id;
      }
      if (!selectedVariationId && str(it.sku)) selectedVariationId = entries.find(([, v]) => v.sku && v.sku === str(it.sku))?.[1].id;
    }
    items.push({
      index,
      name: str(it.name),
      quantity,
      lineTotal: numOr(it.lineTotal, numOr(it.unitPrice) * quantity),
      hhcProductId: link.hhcProductId,
      options: link.hhcType === "variable" ? options : [],
      ...(selectedVariationId ? { selectedVariationId } : {}),
    });
  }

  const status = str(order.orderStatus);
  const [fulfilment, verification] = await Promise.all([
    getHhcFulfilment(store, orderId),
    str(order.paymentMethod) === "cod" ? store.collection("orderVerifications").doc(orderId).get() : Promise.resolve(null),
  ]);
  const codStatus = verification?.exists ? str(verification.data()?.status) : "";
  let blockedReason: string | null = null;
  if (fulfilment?.status === "sent") blockedReason = "Already sent to HHC.";
  else if (fulfilment?.status === "unknown") blockedReason = "A previous send may have reached HHC - check your HHC orders first.";
  else if (fulfilment?.status === "sending") blockedReason = "This order is being sent right now.";
  else if (codStatus === "pending" || codStatus === "rejected")
    blockedReason = codStatus === "rejected" ? "This COD order was rejected in Order Verification." : "Approve this COD order in Order Verification first - HHC charges for returned parcels.";
  else if (status === "pending") blockedReason = "Confirm the order with the customer first (Order Verification) - HHC charges for returned parcels.";
  else if (!SENDABLE_STATUSES.has(status)) blockedReason = `Orders that are ${status || "in this state"} can't be sent to HHC.`;

  const addr = (order.shippingAddress ?? {}) as Rec;
  const hhcTotal = items.reduce((s, i) => s + i.lineTotal, 0);
  const allHhc = ownItems.length === 0;
  return {
    orderId,
    orderNumber: str(order.orderNumber),
    blockedReason,
    items,
    ownItems,
    defaults: {
      fullName: str(addr.fullName),
      phone: str(addr.phone),
      address: [str(addr.line1), str(addr.line2), str(addr.city), str(addr.state)].filter(Boolean).join(", "),
      cityText: str(addr.city),
      // Whole order total when HHC ships everything; otherwise only the HHC items (admin can edit).
      sellPrice: Math.round(allHhc ? numOr(order.total, hhcTotal) : hhcTotal),
      paymentMethod: str(order.paymentMethod) === "cod" ? "cod" : "ap",
    },
    fulfilment,
  };
}

export interface SendInput {
  choices: HhcOrderChoices & { cityName?: string };
  /** item index -> chosen HHC variation id (only for items the server couldn't resolve). */
  variations: Record<number, number>;
}

/** Builds HHC order lines from the server's view + the admin's option choices (only offered ids accepted). */
export function linesFromView(view: HhcOrderView, chosen: Record<number, number>): { lines: HhcOrderLine[]; errors: string[] } {
  const errors: string[] = [];
  const lines = view.items.map((i) => {
    let variation = i.selectedVariationId;
    if (i.options.length) {
      const pick = Number(chosen?.[i.index]);
      if (Number.isInteger(pick) && i.options.some((o) => o.id === pick)) variation = pick;
      if (!variation) errors.push(`Choose the HHC option for "${i.name}".`);
    }
    return { product_id: i.hhcProductId, ...(variation ? { variation_id: variation } : {}), quantity: i.quantity };
  });
  return { lines, errors };
}

/** HHC's cost preview for the order as it would be sent. */
export async function previewHhcOrder(store: DocumentReference, client: HhcClient, orderId: string, input: SendInput) {
  const view = await getHhcOrderView(store, orderId);
  if (!view) throw new HhcApiError("This order has no HHC products.", 404);
  const { lines, errors } = linesFromView(view, input.variations);
  if (errors.length) throw new HhcApiError(errors.join(" "), 400);
  if (!/^\d+-\d+$/.test(input.choices?.destinationCity ?? "")) throw new HhcApiError("Choose the customer's city from HHC's list.", 400);
  const preview = await client.checkoutPreview({
    products: lines,
    payment_method: input.choices.paymentMethod === "ap" ? "ap" : "cod",
    shp_type: input.choices.shipmentType === 2 ? 2 : 1,
    destination_city: input.choices.destinationCity,
  });
  const sell = Number(input.choices.sellPrice);
  return { ...preview, estimatedProfit: preview.total !== null && Number.isFinite(sell) ? Math.round(sell - preview.total) : null };
}

/**
 * Places the order with HHC. Returns the stored fulfilment. Throws HhcApiError for anything the
 * admin must fix; an uncertain outcome is stored as "unknown" (and thrown) - never retried.
 */
export async function sendOrderToHhc(store: DocumentReference, client: HhcClient, orderId: string, input: SendInput, actorUid: string): Promise<HhcFulfilment> {
  const view = await getHhcOrderView(store, orderId);
  if (!view) throw new HhcApiError("This order has no HHC products.", 404);
  if (view.blockedReason) throw new HhcApiError(view.blockedReason, 409);
  const { lines, errors } = linesFromView(view, input.variations);
  const built = buildHhcOrderPayload(lines, input.choices);
  if (errors.length || !built.ok) throw new HhcApiError([...errors, ...(built.ok ? [] : built.errors)].join(" "), 400);

  // Transaction lock: only one send per order, ever (a failed send can be retried).
  const ref = hhcOrdersCol(store).doc(orderId);
  await store.firestore.runTransaction(async (tx) => {
    const cur = effective((await tx.get(ref)).data() as HhcFulfilment | undefined);
    if (cur?.status === "sent") throw new HhcApiError("Already sent to HHC.", 409);
    if (cur?.status === "unknown") throw new HhcApiError("A previous send may have reached HHC - check your HHC orders first.", 409);
    if (cur?.status === "sending") throw new HhcApiError("This order is being sent right now.", 409);
    tx.set(ref, {
      orderId,
      orderNumber: view.orderNumber,
      status: "sending",
      startedAt: Date.now(),
      sentBy: actorUid,
      sellPrice: Math.round(input.choices.sellPrice),
      paymentMethod: input.choices.paymentMethod,
      destinationCity: input.choices.destinationCity,
      cityName: String(input.choices.cityName ?? "").slice(0, 120),
      bpId: input.choices.bpId,
      shipmentType: input.choices.shipmentType,
      lines,
      error: null,
    });
  });

  let placed: HhcOrderStatus;
  try {
    placed = await client.placeOrder(built.body);
  } catch (err) {
    const status = err instanceof HhcApiError ? err.status : 0;
    // 4xx (except a timeout) = HHC refused; nothing was created and the admin can fix + retry.
    const refused = status >= 400 && status < 500 && status !== 408;
    await ref.set(
      {
        status: refused ? "failed" : "unknown",
        error: err instanceof HhcApiError ? err.message : "Unexpected error while sending to HHC.",
      },
      { merge: true }
    );
    if (refused) throw err;
    throw new HhcApiError(
      "We couldn't confirm whether HHC received this order (connection problem). Check \"My Orders\" in your HHC account: if it's there, enter its HHC order number here; if not, mark it as not sent and try again.",
      503
    );
  }

  // HHC has the order now. Recording it must not turn a success into "unknown": retry with the
  // bare minimum if the full write fails.
  const now = Date.now();
  try {
    await ref.set({ status: "sent", hhcOrderId: placed.id, sentAt: now, hhc: { ...withoutId(placed), syncedAt: now }, final: false, error: null }, { merge: true });
  } catch {
    await ref.set({ status: "sent", hhcOrderId: placed.id, sentAt: now, final: false, error: null }, { merge: true });
  }
  const mixed = view.ownItems.length > 0;
  await ref.set({ mixed }, { merge: true }).catch(() => undefined);
  await applyHhcStatus(store, orderId, placed, mixed).catch((err) => console.error("[hhc] status after send failed", err instanceof Error ? err.message : err));
  return (await getHhcFulfilment(store, orderId))!;
}

/** HHC status snapshot without the id and without undefined fields (Firestore rejects undefined). */
function withoutId(o: HhcOrderStatus): Omit<HhcOrderStatus, "id"> {
  const rest: Partial<HhcOrderStatus> = { ...o };
  delete rest.id;
  return stripUndef(rest as Rec) as Omit<HhcOrderStatus, "id">;
}
function stripUndef<T extends Rec>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/** After checking HHC by hand: the uncertain/failed send did NOT create an order there. */
export async function markHhcOrderNotSent(store: DocumentReference, orderId: string): Promise<void> {
  const ref = hhcOrdersCol(store).doc(orderId);
  await store.firestore.runTransaction(async (tx) => {
    const cur = effective((await tx.get(ref)).data() as HhcFulfilment | undefined);
    if (!cur) return;
    if (cur.status !== "unknown" && cur.status !== "failed") throw new HhcApiError("Only an unconfirmed or failed send can be reset.", 409);
    tx.delete(ref);
  });
}

/** After checking HHC by hand: the uncertain send DID create HHC order `hhcOrderId`. */
export async function linkExistingHhcOrder(store: DocumentReference, orderId: string, hhcOrderId: number, actorUid: string): Promise<void> {
  if (!Number.isInteger(hhcOrderId) || hhcOrderId <= 0) throw new HhcApiError("Enter the HHC order number (digits only).", 400);
  const dup = await hhcOrdersCol(store).where("hhcOrderId", "==", hhcOrderId).limit(1).get();
  if (!dup.empty && dup.docs[0].id !== orderId) throw new HhcApiError("That HHC order is already linked to another order.", 409);
  const ref = hhcOrdersCol(store).doc(orderId);
  await store.firestore.runTransaction(async (tx) => {
    const cur = effective((await tx.get(ref)).data() as HhcFulfilment | undefined);
    if (cur?.status !== "unknown" && cur?.status !== "failed") throw new HhcApiError("Only an unconfirmed send can be linked by hand.", 409);
    tx.set(ref, { status: "sent", hhcOrderId, sentAt: Date.now(), sentBy: actorUid, error: null, final: false }, { merge: true });
  });
}

/**
 * Pulls status + tracking for this store's open HHC orders (only HHC's order LIST carries
 * tracking numbers, so recent pages are scanned newest-first). Copies the courier tracking
 * number onto the order when the store hasn't entered one.
 */
export async function syncHhcOrderStatuses(
  store: DocumentReference,
  client: HhcClient,
  opts: { onlyOrderId?: string; maxPages?: number; deadline?: number } = {}
): Promise<{ checked: number; updated: number; trackingAdded: number; statusAdvanced: number }> {
  const open = (await hhcOrdersCol(store).where("status", "==", "sent").get()).docs
    .map((d) => d.data() as HhcFulfilment)
    .filter((f) => !f.final && f.hhcOrderId && (!opts.onlyOrderId || f.orderId === opts.onlyOrderId));
  const result = { checked: 0, updated: 0, trackingAdded: 0, statusAdvanced: 0 };
  if (!open.length) return result;

  const wanted = new Map(open.map((f) => [f.hhcOrderId!, f]));
  const minId = Math.min(...Array.from(wanted.keys()));
  const found = new Map<number, HhcOrderStatus>();
  for (let page = 1; page <= (opts.maxPages ?? 5); page++) {
    if (opts.deadline && Date.now() > opts.deadline) break;
    const res = await client.listOrders(page, 100);
    for (const o of res.items) if (wanted.has(o.id)) found.set(o.id, o);
    const oldest = res.items.length ? Math.min(...res.items.map((o) => o.id)) : 0;
    if (found.size === wanted.size || !res.items.length || oldest <= minId || page * res.perPage >= res.total) break;
  }

  for (const [hhcId, s] of Array.from(found.entries())) {
    const f = wanted.get(hhcId)!;
    result.checked++;
    const batch = store.firestore.batch();
    const final = isFinalHhcStatus(s);
    // Mixed order: HHC's tracking/status belong to the HHC parcel only - keep them on the HHC record.
    const mixed = await orderHasOwnItems(store, f.orderId).catch(() => true);
    batch.set(hhcOrdersCol(store).doc(f.orderId), { hhc: { ...withoutId(s), syncedAt: Date.now() }, final, mixed }, { merge: true });
    result.updated++;
    if (s.trackingNo && !mixed) {
      const orderRef = store.collection("orders").doc(f.orderId);
      const order = (await orderRef.get()).data() as Rec | undefined;
      if (order && !str(order.trackingNumber)) {
        batch.update(orderRef, {
          trackingNumber: s.trackingNo.slice(0, 60),
          ...(s.courier ? { courierName: s.courier.slice(0, 60) } : {}),
          trackingMode: "external",
          updatedAt: FieldValue.serverTimestamp(),
        });
        result.trackingAdded++;
      }
    }
    await batch.commit();
    if (await applyHhcStatus(store, f.orderId, s, mixed).catch(() => false)) result.statusAdvanced++;
  }
  return result;
}

/** HHC RCP (failed delivery) list matched to this store's orders. */
export async function getRcpWithOrders(store: DocumentReference, client: HhcClient) {
  const rcp = await client.listRcpOrders();
  const ids = rcp.map((r) => r.id);
  const byHhc = new Map<number, HhcFulfilment>();
  for (let i = 0; i < ids.length; i += 30) {
    const snap = await hhcOrdersCol(store).where("hhcOrderId", "in", ids.slice(i, i + 30)).get();
    snap.docs.forEach((d) => {
      const f = d.data() as HhcFulfilment;
      if (f.hhcOrderId) byHhc.set(f.hhcOrderId, f);
    });
  }
  return rcp.map((r) => {
    const f = byHhc.get(r.id);
    return { ...r, orderId: f?.orderId ?? null, orderNumber: f?.orderNumber ?? null, decision: f?.rcpDecision ?? null };
  });
}

export async function decideRcp(
  store: DocumentReference,
  client: HhcClient,
  hhcOrderId: number,
  decision: "reattempt" | "return",
  reason: string,
  actorUid: string
): Promise<void> {
  if (decision !== "reattempt" && decision !== "return") throw new HhcApiError("Choose re-attempt or return.", 400);
  const clean = String(reason ?? "").trim().slice(0, 255);
  if (decision === "reattempt" && clean.length < 3) throw new HhcApiError("Add a short note for the courier (e.g. customer confirmed, call before delivery).", 400);
  await client.rcpDecision(hhcOrderId, decision, clean);
  const snap = await hhcOrdersCol(store).where("hhcOrderId", "==", hhcOrderId).limit(1).get();
  if (!snap.empty) await snap.docs[0].ref.set({ rcpDecision: { decision, reason: clean, at: Date.now(), by: actorUid } }, { merge: true });
}

// ---------------------------------------------------------------------------------------------
// Order status from HHC (forward only)
// ---------------------------------------------------------------------------------------------

const CHAIN = ["confirmed", "processing", "packed", "shipped", "delivered"] as const;
type ChainStatus = (typeof CHAIN)[number];

/**
 * What HHC's status means for our order. Only FORWARD steps are automatic; returns,
 * cancellations and "on hold" are never applied automatically (stock, refunds and commission
 * need a person) - they come back as `attention`.
 */
export function orderStatusFromHhc(s: { orderStatus?: string; shipmentStatus?: string }): { target: ChainStatus | null; attention: string | null } {
  const label = [s.orderStatus, s.shipmentStatus].filter(Boolean).join(" / ");
  const t = label.toLowerCase();
  if (/return|cancel|on hold|hold/.test(t)) return { target: null, attention: label };
  if (/delivered/.test(t) && !/shipper/.test(t)) return { target: "delivered", attention: null };
  if (/dispatched|in transit|out for delivery|arrived at destination|arrived at station|re-?attempt|rcp|shipper advice|validation required|unsuccessful|attempt/.test(t))
    return { target: "shipped", attention: null };
  if (/arrived at hhc/.test(t)) return { target: "packed", attention: null };
  if (/booked|ready for pickup|pickup ready|processing/.test(t)) return { target: "processing", attention: null };
  return { target: null, attention: null };
}

/**
 * Moves the order forward to `target` along confirmed -> processing -> packed -> shipped ->
 * delivered (one history entry per step, noted "HHC: ..."), in a transaction. Never moves back,
 * never cancels, never books a courier. A delivered COD order is recorded as paid (same
 * commission ledger entry the admin "Delivered" action makes).
 */
export async function advanceOrderFromHhc(store: DocumentReference, orderId: string, target: ChainStatus, hhcLabel: string): Promise<boolean> {
  const orderRef = store.collection("orders").doc(orderId);
  const now = Date.now();
  const moved = await store.firestore.runTransaction(async (tx) => {
    const order = (await tx.get(orderRef)).data() as Rec | undefined;
    if (!order) return null;
    const cur = str(order.orderStatus) as ChainStatus;
    const from = CHAIN.indexOf(cur);
    const to = CHAIN.indexOf(target);
    if (from < 0 || to <= from) return null; // pending/cancelled/refunded or already there
    const steps = CHAIN.slice(from + 1, to + 1).map((status, i) => ({ status, at: now + i, note: `HHC: ${hhcLabel}`.slice(0, 200) }));
    tx.update(orderRef, {
      orderStatus: target,
      statusHistory: FieldValue.arrayUnion(...steps),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { paymentMethod: str(order.paymentMethod), paymentStatus: str(order.paymentStatus) };
  });
  if (!moved) return false;

  const logs = store.collection("orderActivityLogs");
  await logs.add({ orderId, action: "status_changed", actorUid: "hhc-sync", meta: { status: target, source: "hhc" }, createdAt: FieldValue.serverTimestamp() });

  if (target === "delivered" && moved.paymentMethod === "cod" && moved.paymentStatus !== "paid") {
    try {
      const { created } = await recordPaymentRecognized({ storeId: store.id, orderId, actorUid: "hhc-sync" });
      if (created) {
        await orderRef.update({
          paymentStatus: "paid",
          paymentStatusHistory: FieldValue.arrayUnion({ status: "paid", at: Date.now(), note: "Auto-recorded on COD delivery (HHC)" }),
          updatedAt: FieldValue.serverTimestamp(),
        });
        await logs.add({ orderId, action: "payment_status_changed", actorUid: "hhc-sync", meta: { status: "paid", note: "auto-cod-delivery-lock" }, createdAt: FieldValue.serverTimestamp() });
      }
    } catch (err) {
      // Same as the admin action: the commission lock is best-effort and never blocks the status.
      console.error("[hhc] COD delivery auto-lock failed", err instanceof Error ? err.message : err);
    }
  }
  return true;
}

/** Applies one HHC status snapshot: forward status move or an attention flag. */
async function applyHhcStatus(store: DocumentReference, orderId: string, s: { orderStatus?: string; shipmentStatus?: string }, mixed = false): Promise<boolean> {
  const { target, attention } = orderStatusFromHhc(s);
  await hhcOrdersCol(store).doc(orderId).set({ attention: attention ?? null }, { merge: true });
  // Mixed order: HHC delivering ITS parcel doesn't mean the store's own parcel arrived - the admin
  // moves the order (and marks COD paid) when both parcels are delivered.
  if (!target || mixed) return false;
  return advanceOrderFromHhc(store, orderId, target, [s.orderStatus, s.shipmentStatus].filter(Boolean).join(" / "));
}
