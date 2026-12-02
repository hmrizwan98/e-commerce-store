/**
 * HHC phases 2-4 against the LOCAL Firestore emulator (writes data), HHC API mocked:
 * stock/cost sync, repricing, sending orders (success / refused / uncertain), status + tracking
 * sync, RCP decisions.
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8086 npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-hhc-flows-emulator.ts
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host || !/^(127\.0\.0\.1|localhost):\d+$/.test(host)) {
  console.error("REFUSING TO RUN: set FIRESTORE_EMULATOR_HOST to a local emulator (127.0.0.1:<port>). This test writes data.");
  process.exit(1);
}

import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore, type Firestore, type DocumentReference } from "firebase-admin/firestore";
import { HhcClient, type FetchLike } from "../src/lib/integrations/hhc/hhc-client";
import { applyHhcProduct, listCostChanges, repriceHhcProduct, syncHhcProducts } from "../src/lib/integrations/hhc/hhc-sync";
import {
  decideRcp,
  getHhcFulfilment,
  getHhcOrderView,
  getRcpWithOrders,
  linkExistingHhcOrder,
  markHhcOrderNotSent,
  sendOrderToHhc,
  syncHhcOrderStatuses,
  advanceOrderFromHhc,
  type SendInput,
} from "../src/lib/integrations/hhc/hhc-orders";
import { selectionKey, type SupplierLink } from "../src/lib/integrations/hhc/hhc-data";

let db: Firestore;
const run = Date.now().toString(36);

// ---- mock HHC ----
type Handler = (path: string, init: RequestInit, url: URL) => { status: number; body?: unknown } | "network";
function hhc(handler: Handler) {
  const calls: { path: string; body?: unknown }[] = [];
  const impl: FetchLike = async (url, init) => {
    const u = new URL(url);
    const path = u.pathname.replace("/api/dropshipper/open/", "");
    calls.push({ path, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const r = handler(path, init, u);
    if (r === "network") throw new Error("socket hang up");
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status });
  };
  return { client: new HhcClient("K", impl), calls };
}

const POLO = (over: { qty?: [number, number, number]; cost?: number } = {}) => ({
  id: 501, slug: "polo-501", name: "Polo", type: "variable", wholesalePrice: 900, quantity: 0,
  variations: [
    { id: 5011, status: 1, sale_price: over.cost ?? 900, quantity: over.qty?.[0] ?? 10, sku: "B-M", attribute_values: [{ attribute_name: "Color", attribute_value: "Blue" }, { attribute_name: "Size", attribute_value: "M" }] },
    { id: 5012, status: 1, sale_price: 950, quantity: over.qty?.[1] ?? 8, sku: "B-L", attribute_values: [{ attribute_name: "Color", attribute_value: "Blue" }, { attribute_name: "Size", attribute_value: "L" }] },
    { id: 5013, status: 1, sale_price: over.cost ?? 900, quantity: over.qty?.[2] ?? 7, sku: "K-M", attribute_values: [{ attribute_name: "Color", attribute_value: "Black" }, { attribute_name: "Size", attribute_value: "M" }] },
  ],
});

async function seedStore(name: string): Promise<DocumentReference> {
  const store = db.collection("stores").doc(`flow-${name}-${run}`);
  await store.set({ name, status: "active" });
  const product = store.collection("products").doc("polo");
  await product.set({ name: "Polo", price: 1350, stock: 25, hasVariants: true, isDeleted: false });
  const v = [
    { id: "v1", sel: { Color: "Blue", Size: "M" }, stock: 10, price: 1350, sku: "B-M" },
    { id: "v2", sel: { Color: "Blue", Size: "L" }, stock: 8, price: 1430, sku: "B-L" },
    { id: "v3", sel: { Color: "Black", Size: "M" }, stock: 7, price: 1350, sku: "K-M" },
  ];
  for (const x of v) await product.collection("variants").doc(x.id).set({ attributeSelections: x.sel, stock: x.stock, price: x.price, sku: x.sku, productId: "polo" });
  await store.collection("products").doc("mug").set({ name: "Mug", price: 700, stock: 5, hasVariants: false, isDeleted: false });
  const link = (over: Partial<SupplierLink>): SupplierLink & { status: string } => ({
    provider: "hhc", productId: "polo", hhcProductId: 501, hhcSlug: "polo-501", hhcType: "variable", wholesalePrice: 900,
    variations: {
      [selectionKey({ Color: "Blue", Size: "M" })]: { id: 5011, wholesalePrice: 900, sku: "B-M" },
      [selectionKey({ Color: "Blue", Size: "L" })]: { id: 5012, wholesalePrice: 950, sku: "B-L" },
      [selectionKey({ Color: "Black", Size: "M" })]: { id: 5013, wholesalePrice: 900, sku: "K-M" },
    },
    pricing: { type: "percent", value: 50 }, pricedAtWholesale: 900, supplierName: "S", supplierCity: "Karachi",
    importedAt: 1, importedBy: "a", lastSyncedAt: 1, status: "linked", ...over,
  });
  await store.collection("supplierLinks").doc("hhc-501").set(link({}));
  await store.collection("supplierLinks").doc("hhc-502").set(link({ productId: "mug", hhcProductId: 502, hhcType: "simple", variations: {}, wholesalePrice: 400, pricedAtWholesale: 400 }));
  return store;
}

before(() => {
  if (!getApps().length) initializeApp({ projectId: "demo-p0" });
  db = getFirestore();
  // Same Firestore settings as the app's adminDb() (src/lib/firebase/admin.ts), and mark them
  // applied so modules that call adminDb() (commission ledger) reuse this instance.
  db.settings({ ignoreUndefinedProperties: true });
  (globalThis as Record<symbol, boolean>)[Symbol.for("app.firestoreConfigured")] = true;
});

// ---------------------------------------------------------------- Phase 2
test("sync: variant + product stock follow HHC; cost change flagged, price untouched; gone product -> 0", async () => {
  const store = await seedStore("sync");
  const { client } = hhc((path, _i, u) => {
    if (path === "products") {
      const id = u.searchParams.get("filters[0][value]");
      if (id === "501") return { status: 200, body: { data: [POLO({ qty: [3, 0, 5], cost: 1000 })] } };
      return { status: 200, body: { data: [] } }; // 502 gone from HHC
    }
    return { status: 404 };
  });
  const s = await syncHhcProducts(store, client);
  assert.deepEqual([s.checked, s.stockUpdated, s.unavailable, s.costChanges, s.errors], [2, 2, 1, 1, 0]);
  const polo = (await store.collection("products").doc("polo").get()).data()!;
  assert.deepEqual([polo.stock, polo.price], [8, 1350], "stock = 3+0+5, price unchanged");
  const v = await store.collection("products").doc("polo").collection("variants").get();
  assert.deepEqual(v.docs.map((d) => [d.id, d.data().stock]).sort(), [["v1", 3], ["v2", 0], ["v3", 5]]);
  assert.equal((await store.collection("products").doc("mug").get()).data()!.stock, 0, "gone from HHC -> out of stock, not deleted");
  assert.equal((await store.collection("supplierLinks").doc("hhc-502").get()).data()!.available, false);
  // Lowest offered cost went 900 -> 950 (5011/5013 now 1000, 5012 still 950).
  assert.deepEqual((await listCostChanges(store)).map((c) => [c.productId, c.from, c.to]), [["polo", 900, 950]]);
});

test("sync: a deleted product is skipped; reprice applies the markup to HHC's current costs", async () => {
  const store = await seedStore("reprice");
  const { client } = hhc((path) => (path === "products" ? { status: 200, body: { data: [POLO({ cost: 1000 })] } } : { status: 404 }));
  const r = await repriceHhcProduct(store, "polo", client);
  const v = await store.collection("products").doc("polo").collection("variants").get();
  const prices = Object.fromEntries(v.docs.map((d) => [d.id, d.data().price]));
  assert.deepEqual(prices, { v1: 1500, v2: 1430, v3: 1500 }, "50% markup on 1000 / 950 / 1000, rounded up to Rs.10");
  assert.equal(r.price, 1430, "product price = lowest variant price");
  const link = (await store.collection("supplierLinks").doc("hhc-501").get()).data()!;
  assert.deepEqual([link.pricedAtWholesale, link.costChange], [950, null]);

  await store.collection("products").doc("polo").update({ isDeleted: true });
  const before = (await store.collection("products").doc("polo").get()).data()!.stock;
  const res = await applyHhcProduct(store, link as SupplierLink, null);
  assert.equal(res, null);
  assert.equal((await store.collection("products").doc("polo").get()).data()!.stock, before);
});

// ---------------------------------------------------------------- Phase 3
async function seedOrder(store: DocumentReference, id: string, over: Record<string, unknown> = {}) {
  await store.collection("orders").doc(id).set({
    orderNumber: `ORD-${id}`,
    orderStatus: "confirmed",
    paymentMethod: "cod",
    total: 2900,
    shippingCost: 200,
    items: [
      { productId: "polo", variantId: "v2", name: "Polo (Blue / L)", sku: "B-L", unitPrice: 1430, quantity: 1, lineTotal: 1430 },
      { productId: "mug", name: "Mug", unitPrice: 700, quantity: 1, lineTotal: 700 },
      { productId: "own-1", name: "Own Cap", unitPrice: 500, quantity: 1, lineTotal: 500 },
    ],
    shippingAddress: { fullName: "Ali Khan", phone: "0300-1234567", line1: "House 5, Street 2", city: "Lahore", country: "Pakistan" },
    ...over,
  });
  await store.collection("orderVerifications").doc(id).set({ status: "admin_approved" });
}
/** An order with ONLY HHC products (the default seed also has the store's own "Own Cap"). */
const HHC_ONLY = {
  total: 2330,
  items: [
    { productId: "polo", variantId: "v2", name: "Polo (Blue / L)", sku: "B-L", unitPrice: 1430, quantity: 1, lineTotal: 1430 },
    { productId: "mug", name: "Mug", unitPrice: 700, quantity: 1, lineTotal: 700 },
  ],
};
const INPUT = (over: Partial<SendInput["choices"]> = {}): SendInput => ({
  choices: { destinationCity: "2-105", cityName: "Lahore-Trax", bpId: 3, shipmentType: 1, paymentMethod: "cod", sellPrice: 2130, fullName: "Ali Khan", phone: "0300-1234567", address: "House 5, Street 2, Lahore", ...over },
  variations: {},
});

test("order view: HHC items resolved (variant -> HHC variation), own items listed, blocked until confirmed/verified", async () => {
  const store = await seedStore("view");
  await seedOrder(store, "o1");
  const view = (await getHhcOrderView(store, "o1"))!;
  assert.equal(view.blockedReason, null);
  assert.deepEqual(view.items.map((i) => [i.name, i.hhcProductId, i.selectedVariationId ?? null]), [["Polo (Blue / L)", 501, 5012], ["Mug", 502, null]]);
  assert.deepEqual(view.ownItems, [{ name: "Own Cap", quantity: 1 }]);
  assert.equal(view.defaults.sellPrice, 2130, "mixed order -> only HHC items' total");
  assert.equal(view.defaults.paymentMethod, "cod");

  // Variant regenerated by a product edit (old id gone) -> falls back to SKU.
  await store.collection("orders").doc("o1").update({ "items": [{ productId: "polo", variantId: "gone", name: "Polo", sku: "K-M", unitPrice: 1350, quantity: 1, lineTotal: 1350 }] });
  assert.equal((await getHhcOrderView(store, "o1"))!.items[0].selectedVariationId, 5013);

  await seedOrder(store, "o2", { orderStatus: "pending" });
  await store.collection("orderVerifications").doc("o2").set({ status: "pending" });
  assert.match((await getHhcOrderView(store, "o2"))!.blockedReason!, /Order Verification/);
  await seedOrder(store, "o3", { orderStatus: "shipped" });
  assert.match((await getHhcOrderView(store, "o3"))!.blockedReason!, /can't be sent/);
  await store.collection("orders").doc("o4").set({ orderStatus: "confirmed", items: [{ productId: "own-1", name: "Cap", quantity: 1 }] });
  assert.equal(await getHhcOrderView(store, "o4"), null, "no HHC items -> no card");
});

test("send: success stores HHC order privately; second send blocked", async () => {
  const store = await seedStore("send");
  await seedOrder(store, "o1");
  const { client, calls } = hhc((path) => (path === "orders" ? { status: 200, body: { id: 9001, order_status_name: "Processing", total: 1850, profit: 250 } } : { status: 404 }));
  const f = await sendOrderToHhc(store, client, "o1", INPUT(), "admin-1");
  assert.deepEqual([f.status, f.hhcOrderId, f.hhc?.profit], ["sent", 9001, 250]);
  const body = calls.find((c) => c.path === "orders")!.body as Record<string, unknown>;
  assert.deepEqual(body.products, [{ product_id: 501, variation_id: 5012, quantity: 1 }, { product_id: 502, quantity: 1 }], "own items never sent");
  assert.equal(body.phone, "03001234567");
  const order = (await store.collection("orders").doc("o1").get()).data()!;
  assert.ok(!JSON.stringify(order).includes("9001"), "HHC data not on the order doc");
  await assert.rejects(sendOrderToHhc(store, client, "o1", INPUT(), "admin-1"), /Already sent/);
  assert.equal(calls.filter((c) => c.path === "orders").length, 1);
});

test("send: HHC refusal (422) -> failed, can fix and retry; invalid input never calls HHC", async () => {
  const store = await seedStore("refuse");
  await seedOrder(store, "o1");
  let attempt = 0;
  const { client, calls } = hhc((path) => {
    if (path !== "orders") return { status: 404 };
    attempt++;
    return attempt === 1 ? { status: 422, body: { success: false, error: "We can't proceed your order at loss" } } : { status: 200, body: { id: 9100 } };
  });
  await assert.rejects(sendOrderToHhc(store, client, "o1", INPUT({ sellPrice: 100 }), "a"), /at loss/);
  assert.equal((await getHhcFulfilment(store, "o1"))!.status, "failed");
  await assert.rejects(sendOrderToHhc(store, client, "o1", INPUT({ phone: "123" }), "a"), /Pakistani number/);
  assert.equal(calls.length, 1, "validation failure made no HHC call");
  const f = await sendOrderToHhc(store, client, "o1", INPUT({ sellPrice: 2600 }), "a");
  assert.deepEqual([f.status, f.hhcOrderId], ["sent", 9100]);
});

test("send: connection lost -> 'unknown', never retried automatically; resolve by hand", async () => {
  const store = await seedStore("unknown");
  await seedOrder(store, "o1");
  await seedOrder(store, "o2");
  const { client, calls } = hhc((path) => (path === "orders" ? "network" : { status: 404 }));
  await assert.rejects(sendOrderToHhc(store, client, "o1", INPUT(), "a"), /couldn't confirm/);
  assert.equal(calls.filter((c) => c.path === "orders").length, 1, "POST not retried");
  assert.equal((await getHhcFulfilment(store, "o1"))!.status, "unknown");
  await assert.rejects(sendOrderToHhc(store, client, "o1", INPUT(), "a"), /may have reached HHC/);
  // It was there -> link it.
  await linkExistingHhcOrder(store, "o1", 9200, "a");
  assert.deepEqual([(await getHhcFulfilment(store, "o1"))!.status, (await getHhcFulfilment(store, "o1"))!.hhcOrderId], ["sent", 9200]);
  // Another order can't claim the same HHC order.
  await assert.rejects(sendOrderToHhc(store, client, "o2", INPUT(), "a"), /couldn't confirm/);
  await assert.rejects(linkExistingHhcOrder(store, "o2", 9200, "a"), /already linked/);
  // It wasn't there -> reset, then sending is allowed again.
  await markHhcOrderNotSent(store, "o2");
  assert.equal(await getHhcFulfilment(store, "o2"), null);
  await assert.rejects(markHhcOrderNotSent(store, "o1"), /Only an unconfirmed/);
  // An interrupted send ("sending" for > 2 min) counts as unknown too.
  await store.collection("hhcOrders").doc("o2").set({ orderId: "o2", status: "sending", startedAt: Date.now() - 10 * 60_000 });
  assert.equal((await getHhcFulfilment(store, "o2"))!.status, "unknown");
  await assert.rejects(sendOrderToHhc(store, client, "o2", INPUT(), "a"), /may have reached HHC/);
});

// ---------------------------------------------------------------- Phase 4
test("status sync: tracking copied onto the order only when empty; final orders stop syncing", async () => {
  const store = await seedStore("status");
  await seedOrder(store, "o1", HHC_ONLY);
  await seedOrder(store, "o2", { ...HHC_ONLY, trackingNumber: "STORE-OWN-CN" });
  await store.collection("hhcOrders").doc("o1").set({ orderId: "o1", orderNumber: "ORD-o1", status: "sent", hhcOrderId: 9301, final: false });
  await store.collection("hhcOrders").doc("o2").set({ orderId: "o2", orderNumber: "ORD-o2", status: "sent", hhcOrderId: 9302, final: false });
  let pages = 0;
  const { client } = hhc((path, _i, u) => {
    if (path !== "orders") return { status: 404 };
    pages++;
    const page = Number(u.searchParams.get("page"));
    const data = page === 1
      ? [{ id: 9400, order_status_name: "Booked" }, { id: 9302, order_status_name: "Delivered", tracking_no: "LEO-2", courier_name: "Leopards" }]
      : [{ id: 9301, order_status_name: "Dispatched From HHC", shipment_status_name: "In Transit", tracking_no: "TRX-1", courier_name: "Trax" }];
    return { status: 200, body: { current_page: page, per_page: 2, total: 6, data } };
  });
  const r = await syncHhcOrderStatuses(store, client);
  assert.deepEqual([r.checked, r.trackingAdded, r.statusAdvanced, pages], [2, 1, 2, 2]);
  const o1s = (await store.collection("orders").doc("o1").get()).data()!;
  assert.equal(o1s.orderStatus, "shipped", "Dispatched From HHC -> shipped");
  assert.deepEqual(o1s.statusHistory.map((h: { status: string }) => h.status), ["processing", "packed", "shipped"], "one history entry per step");
  const o2s = (await store.collection("orders").doc("o2").get()).data()!;
  assert.deepEqual([o2s.orderStatus, o2s.paymentStatus], ["delivered", "paid"], "COD delivered -> paid");
  const o1 = (await store.collection("orders").doc("o1").get()).data()!;
  assert.deepEqual([o1.trackingNumber, o1.courierName], ["TRX-1", "Trax"]);
  assert.equal((await store.collection("orders").doc("o2").get()).data()!.trackingNumber, "STORE-OWN-CN", "store's own CN never overwritten");
  assert.equal((await getHhcFulfilment(store, "o2"))!.final, true);
  pages = 0;
  await syncHhcOrderStatuses(store, client, { onlyOrderId: "o2" });
  assert.equal(pages, 0, "final order not fetched again");
});

test("RCP: list matched to our orders; decisions sent to HHC and recorded", async () => {
  const store = await seedStore("rcp");
  await seedOrder(store, "o1");
  await store.collection("hhcOrders").doc("o1").set({ orderId: "o1", orderNumber: "ORD-o1", status: "sent", hhcOrderId: 9501 });
  const { client, calls } = hhc((path) => {
    if (path === "rcp_orders") return { status: 200, body: { data: [{ id: 9501, consignee_name: "Ali", rcpReason: "Not available" }, { id: 7777, consignee_name: "Other" }] } };
    if (path === "rcp_status_update") return { status: 200, body: { success: true } };
    return { status: 404 };
  });
  const list = await getRcpWithOrders(store, client);
  assert.deepEqual(list.map((x) => [x.id, x.orderNumber]), [[9501, "ORD-o1"], [7777, null]]);
  await assert.rejects(decideRcp(store, client, 9501, "reattempt", "", "a"), /short note/);
  await decideRcp(store, client, 9501, "reattempt", "Customer confirmed, call before delivery", "a");
  assert.deepEqual(calls.find((c) => c.path === "rcp_status_update")!.body, { order_id: 9501, ord_status_id: 17, reason: "Customer confirmed, call before delivery" });
  assert.equal((await getHhcFulfilment(store, "o1"))!.rcpDecision!.decision, "reattempt");
  await decideRcp(store, client, 7777, "return", "", "a");
  assert.deepEqual(calls.filter((c) => c.path === "rcp_status_update")[1].body, { order_id: 7777, ord_status_id: 20, reason: null });
});

test("forward-only status: never moves back, never touches pending/cancelled; returns only flag attention", async () => {
  const store = await seedStore("advance");
  await seedOrder(store, "o1", { orderStatus: "shipped" });
  assert.equal(await advanceOrderFromHhc(store, "o1", "processing", "Booked"), false, "no move back");
  assert.equal((await store.collection("orders").doc("o1").get()).data()!.orderStatus, "shipped");
  await seedOrder(store, "o2", { orderStatus: "pending" });
  assert.equal(await advanceOrderFromHhc(store, "o2", "shipped", "Dispatched"), false, "pending (unconfirmed) never advanced");
  await seedOrder(store, "o3", { orderStatus: "cancelled" });
  assert.equal(await advanceOrderFromHhc(store, "o3", "delivered", "Delivered"), false);
  await seedOrder(store, "o4", { paymentMethod: "bank_transfer", paymentStatus: "paid" });
  assert.equal(await advanceOrderFromHhc(store, "o4", "delivered", "Delivered"), true);
  const o4 = (await store.collection("orders").doc("o4").get()).data()!;
  assert.deepEqual([o4.orderStatus, o4.paymentStatus, o4.statusHistory.length], ["delivered", "paid", 4]);
  const logs = await store.collection("orderActivityLogs").where("orderId", "==", "o4").get();
  assert.ok(logs.docs.some((d) => d.data().actorUid === "hhc-sync" && d.data().meta?.status === "delivered"));

  await seedOrder(store, "o5");
  await store.collection("hhcOrders").doc("o5").set({ orderId: "o5", orderNumber: "ORD-o5", status: "sent", hhcOrderId: 9601, final: false });
  const { client } = hhc((path) => (path === "orders" ? { status: 200, body: { data: [{ id: 9601, order_status_name: "Return In Transit" }] } } : { status: 404 }));
  const r = await syncHhcOrderStatuses(store, client);
  assert.equal(r.statusAdvanced, 0);
  assert.equal((await store.collection("orders").doc("o5").get()).data()!.orderStatus, "confirmed", "return never applied automatically");
  assert.equal((await getHhcFulfilment(store, "o5"))!.attention, "Return In Transit");
});

test("send: order moves to processing right after HHC accepts it", async () => {
  const store = await seedStore("sendstatus");
  await seedOrder(store, "o1", HHC_ONLY);
  const { client } = hhc((path) => (path === "orders" ? { status: 200, body: { id: 9700, order_status_name: "Processing" } } : { status: 404 }));
  await sendOrderToHhc(store, client, "o1", INPUT(), "a");
  assert.equal((await store.collection("orders").doc("o1").get()).data()!.orderStatus, "processing");
});

test("mixed order (HHC + own products): only HHC items sent; HHC status/tracking never applied to the order", async () => {
  const store = await seedStore("mixed");
  await seedOrder(store, "o1"); // Polo + Mug from HHC, Own Cap shipped by the store
  const { client: sendClient, calls } = hhc((path) => (path === "orders" ? { status: 200, body: { id: 9800, order_status_name: "Processing" } } : { status: 404 }));
  const f = await sendOrderToHhc(store, sendClient, "o1", INPUT(), "a");
  assert.equal(f.mixed, true);
  const body = calls.find((c) => c.path === "orders")!.body as Record<string, unknown>;
  assert.deepEqual(body.products, [{ product_id: 501, variation_id: 5012, quantity: 1 }, { product_id: 502, quantity: 1 }], "own cap not sent");
  assert.equal((await store.collection("orders").doc("o1").get()).data()!.orderStatus, "confirmed", "not moved by HHC");

  const { client } = hhc((path) => (path === "orders" ? { status: 200, body: { data: [{ id: 9800, order_status_name: "Delivered", tracking_no: "TRX-9", courier_name: "Trax" }] } } : { status: 404 }));
  const r = await syncHhcOrderStatuses(store, client);
  assert.deepEqual([r.checked, r.trackingAdded, r.statusAdvanced], [1, 0, 0]);
  const order = (await store.collection("orders").doc("o1").get()).data()!;
  assert.equal(order.orderStatus, "confirmed", "own parcel may still be on the way - admin decides");
  assert.notEqual(order.paymentStatus, "paid", "COD not marked paid from the HHC parcel alone");
  assert.equal(order.trackingNumber, undefined, "HHC tracking stays on the HHC card");
  const rec = (await getHhcFulfilment(store, "o1"))!;
  assert.deepEqual([rec.mixed, rec.hhc?.trackingNo, rec.final], [true, "TRX-9", true]);
});
