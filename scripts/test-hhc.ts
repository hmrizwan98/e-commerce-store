/**
 * HHC Dropshipping - unit tests (no network, no Firestore): parsing untrusted API data, supplier
 * HTML sanitising, pricing, product mapping, and the API client (mocked fetch).
 *   npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-hhc.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  lowPriceWarning,
  mapHhcProduct,
  parseHhcCategories,
  parseHhcSuppliers,
  parseHhcProduct,
  parseHhcProductPage,
  safeImageUrl,
  sanitizeSupplierHtml,
  selectionKey,
  sellingPrice,
  slugify,
  validatePricingRule,
} from "../src/lib/integrations/hhc/hhc-data";
import { HHC_API_BASE, HhcApiError, HhcClient, type FetchLike } from "../src/lib/integrations/hhc/hhc-client";

const VARIABLE = {
  id: 501,
  slug: "cotton-shirt-501",
  name: "Cotton Shirt",
  description: '<p onclick="x()">Soft <b>cotton</b></p><script>alert(1)</script>',
  type: "variable",
  wholesalePrice: 900,
  salePrice: 1800,
  quantity: 0,
  stock_status_name: "In Stock",
  store_name: "Karachi Textiles",
  store_city: "Karachi",
  product_thumbnail: "https://cdn.hhc.test/p/501.jpg",
  product_galleries: ["https://cdn.hhc.test/p/501-2.jpg", "javascript:alert(1)", "http://insecure.test/x.jpg"],
  pdr: "4.5",
  variations: [
    { id: 11, name: "Red / M", status: 1, sale_price: 900, quantity: 5, sku: "R-M", attribute_values: [{ attribute_name: "Color", attribute_value: "Red" }, { attribute_name: "Size", attribute_value: "M" }] },
    { id: 12, name: "Red / L", status: 1, sale_price: 950, quantity: 3, attribute_values: [{ attribute_name: "Color", attribute_value: "Red" }, { attribute_name: "Size", attribute_value: "L" }] },
    { id: 13, name: "Blue / M", status: 0, sale_price: 900, quantity: 9, attribute_values: [{ attribute_name: "Color", attribute_value: "Blue" }, { attribute_name: "Size", attribute_value: "M" }] },
  ],
};

test("parsing: untrusted fields are typed, unsafe image links and disabled variations dropped", () => {
  const p = parseHhcProduct(VARIABLE)!;
  assert.equal(p.id, 501);
  assert.equal(p.type, "variable");
  assert.equal(p.pdr, 4.5);
  assert.deepEqual(p.gallery, ["https://cdn.hhc.test/p/501-2.jpg"]);
  assert.deepEqual(p.variations.map((v) => v.id), [11, 12]);
  assert.equal(parseHhcProduct({ name: "no id" }), null);
  assert.equal(parseHhcProduct("garbage"), null);
  assert.equal(parseHhcProduct({ data: { id: 7, name: "Wrapped" } })?.id, 7, "detail wrapped in {data}");
  const page = parseHhcProductPage({ current_page: 2, total: 50, per_page: 24, data: [VARIABLE, { bad: true }] });
  assert.deepEqual([page.page, page.total, page.items.length], [2, 50, 1]);
  assert.deepEqual(parseHhcProductPage(null).items, []);
  assert.equal(safeImageUrl("https://a.b/c.jpg"), "https://a.b/c.jpg");
  for (const bad of ["data:image/png;base64,xx", "javascript:alert(1)", "http://a.b/c.jpg", "/rel.jpg", 5]) assert.equal(safeImageUrl(bad), undefined);
  const cats = parseHhcCategories({ data: [{ id: 1, name: "Home", subcategories: [{ id: 2, name: "Kitchen" }, { name: "no id" }] }, { name: "x" }] });
  assert.deepEqual(cats, [{ id: 1, name: "Home", children: [{ id: 2, name: "Kitchen" }] }]);
  // HHC's documented key is camelCase `subCategories`; disabled (status 0) categories are hidden.
  const cats2 = parseHhcCategories({ data: [{ id: 5, name: "Kids", status: 1, subCategories: [{ id: 6, name: "Toys" }] }, { id: 7, name: "Old", status: 0 }] });
  assert.deepEqual(cats2, [{ id: 5, name: "Kids", children: [{ id: 6, name: "Toys" }] }]);
  const sup = parseHhcSuppliers({ current_page: 1, total: 120, data: [{ id: 42, storeName: "Polo House", city_name: "Lahore", products_count: "34", sdr: 95 }, { id: "x", storeName: "bad" }, { id: 5 }] });
  assert.deepEqual(sup.items, [{ id: 42, name: "Polo House", city: "Lahore", productCount: 34, deliveryRate: 95 }]);
  assert.equal(sup.total, 120);
});

test("supplier HTML: scripts, handlers, links, iframes, styles and comments are removed", () => {
  assert.equal(sanitizeSupplierHtml("<p>Rich&nbsp;color,\u00a0long&#160;stay</p>"), "<p>Rich color, long stay</p>", "non-breaking spaces become normal spaces so text wraps");
  const attacks = [
    '<img src=x onerror="alert(1)">',
    "<script>alert(1)</script>",
    '<a href="javascript:alert(1)">click</a>',
    '<iframe src="https://evil.test"></iframe>',
    "<style>body{display:none}</style>",
    '<p style="background:url(javascript:alert(1))">x</p>',
    "<svg><script>alert(1)</script></svg>",
    "<!-- <script>alert(1)</script> -->",
    '<div onmouseover="alert(1)">hover</div>',
    '<<script>script>alert(1)<</script>/script>',
    "<scr<script>ipt>alert(1)</script>",
  ];
  for (const a of attacks) {
    const out = sanitizeSupplierHtml(a);
    assert.ok(!/<script|onerror|onmouseover|javascript:|<iframe|<img|<a |<style|<svg|style=/i.test(out), `${a} -> ${out}`);
  }
  assert.equal(sanitizeSupplierHtml('<h1 class="x">Title</h1><p>Hi <strong>there</strong><br/>line</p><ul><li>A</li></ul>'), "<h3>Title</h3><p>Hi <strong>there</strong><br>line</p><ul><li>A</li></ul>");
  assert.equal(sanitizeSupplierHtml("5 < 6 and 7 > 3"), "5 &lt; 6 and 7 &gt; 3");
  assert.equal(sanitizeSupplierHtml(""), "");
});

test("pricing: markup rules, rounding up to Rs.10, validation, low-price warning", () => {
  assert.equal(sellingPrice(1000, { type: "percent", value: 40 }), 1400);
  assert.equal(sellingPrice(999, { type: "percent", value: 0 }), 1000);
  assert.equal(sellingPrice(1234, { type: "fixed", value: 300 }), 1540);
  assert.equal(sellingPrice(-5, { type: "fixed", value: 0 }), 0);
  assert.equal(validatePricingRule({ type: "percent", value: 40 }), null);
  assert.ok(validatePricingRule({ type: "percent", value: -1 }));
  assert.ok(validatePricingRule({ type: "percent", value: NaN }));
  assert.ok(validatePricingRule({ type: "weird" as never, value: 1 }));
  assert.ok(validatePricingRule({ type: "percent", value: 5000 }));
  assert.ok(lowPriceWarning(1000, 900));
  assert.equal(lowPriceWarning(1400, 900), null);
});

test("mapping: variable product -> variants priced per variation, link keeps HHC ids server-side", () => {
  const m = mapHhcProduct(parseHhcProduct(VARIABLE)!, { type: "percent", value: 50 }, { slug: "cotton-shirt", status: "draft" });
  const i = m.input;
  assert.equal(i.hasVariants, true);
  assert.equal(i.variants.length, 2);
  assert.deepEqual(i.variants.map((v) => v.price), [1350, 1430]);
  assert.equal(i.price, 1350, "product price = lowest variant price");
  assert.equal(i.stock, 8, "stock = sum of variation stock");
  assert.deepEqual(i.attributes.map((a) => [a.name, a.values]), [["Color", ["Red"]], ["Size", ["M", "L"]]]);
  assert.deepEqual(i.images, ["https://cdn.hhc.test/p/501.jpg", "https://cdn.hhc.test/p/501-2.jpg"]);
  assert.equal(i.status, "draft");
  assert.ok(!/script|onclick/.test(i.description));
  assert.equal(i.shortDescription, "Soft cotton");
  assert.equal(m.link.variations[selectionKey({ Color: "Red", Size: "L" })].id, 12);
  assert.equal(m.link.wholesalePrice, 900);
  assert.equal((i as unknown as Record<string, unknown>).costPrice, undefined, "wholesale price never goes on the public product doc");
  assert.ok(!JSON.stringify(i).includes("Karachi Textiles"), "supplier name stays private");
});

test("mapping: simple product, warnings for no image / out of stock / low price", () => {
  const m = mapHhcProduct(parseHhcProduct({ id: 9, name: "Mug", type: "simple", wholesalePrice: 500, quantity: 0 })!, { type: "fixed", value: 50 }, { slug: "mug", status: "active" });
  assert.equal(m.input.hasVariants, false);
  assert.equal(m.input.price, 550);
  assert.equal(m.warnings.length, 3);
  assert.equal(slugify("  Ladies' Shoes / Size 7! "), "ladies-shoes-size-7");
  assert.equal(slugify("!!!"), "product");
});

// ---- API client (mocked fetch) ----

function mockFetch(responses: { status: number; body?: unknown; throw?: boolean }[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const r = responses.shift() ?? { status: 500 };
    if (r.throw) throw new Error("network");
    return new Response(r.body === undefined ? "not json" : JSON.stringify(r.body), { status: r.status });
  };
  return { impl, calls };
}

test("client: sends app-key + User-Agent to the HHC API, parses products", async () => {
  const m = mockFetch([{ status: 200, body: { current_page: 1, total: 1, per_page: 24, data: [VARIABLE] } }]);
  const c = new HhcClient("SECRET-KEY-1234", m.impl);
  const page = await c.listProducts({ search: "shirt", categoryId: 3, supplierId: 42, page: 2 });
  assert.equal(page.items[0].name, "Cotton Shirt");
  const { url, init } = m.calls[0];
  assert.ok(url.startsWith(`${HHC_API_BASE}/dropshipper/open/products?`));
  assert.match(url, /search=shirt/);
  assert.match(url, /category_id=3/);
  assert.match(url, /store_id=42/);
  // HHC validates booleans the Laravel way: "true" is rejected (422), only 1/0 pass.
  assert.match(url, /variation_status=1(&|$)/);
  const h = init.headers as Record<string, string>;
  assert.equal(h["app-key"], "SECRET-KEY-1234");
  assert.match(h["User-Agent"], /Webriiz/);
  assert.ok(!url.includes("SECRET-KEY"), "key not in the URL");
});

test("client: GET retried once on 5xx/network, never on 4xx; errors never contain the key", async () => {
  let m = mockFetch([{ status: 502 }, { status: 200, body: { data: [] } }]);
  await new HhcClient("K-123456789", m.impl).listProducts({});
  assert.equal(m.calls.length, 2);

  m = mockFetch([{ status: 0, throw: true }, { status: 0, throw: true }]);
  await assert.rejects(new HhcClient("K-123456789", m.impl).listCategories(), (e: HhcApiError) => /reach HHC/.test(e.message) && !e.message.includes("K-123"));

  m = mockFetch([{ status: 403, body: { success: false, error: "bad key" } }]);
  await assert.rejects(new HhcClient("K-123456789", m.impl).listProducts({}), (e: HhcApiError) => e.status === 403 && !e.message.includes("K-123"));
  assert.equal(m.calls.length, 1);

  m = mockFetch([{ status: 422, body: { success: false, error: "Invalid filter field: aaa" } }]);
  await assert.rejects(new HhcClient("K", m.impl).listProducts({}), /HHC: Invalid filter field/);
});

test("client: POST (verify) is never retried; getProductById filters by id and merges detail", async () => {
  let m = mockFetch([{ status: 500 }]);
  await assert.rejects(new HhcClient("K", m.impl).verifyAppKey("https://shop.test"));
  assert.equal(m.calls.length, 1);
  assert.equal(m.calls[0].init.method, "POST");
  assert.deepEqual(JSON.parse(String(m.calls[0].init.body)), { app_key: "K", website_url: "https://shop.test" });

  m = mockFetch([
    { status: 200, body: { data: [VARIABLE] } },
    { status: 200, body: { id: 501, name: "Cotton Shirt", price: 900, product_galleries: ["https://cdn.hhc.test/p/501-3.jpg"], variations: [] } },
  ]);
  const p = await new HhcClient("K", m.impl).getProductById(501);
  assert.match(decodeURIComponent(m.calls[0].url), /filters\[0\]\[field\]=id&filters\[0\]\[value\]=501&filters\[0\]\[operator\]==/);
  assert.match(m.calls[1].url, /product\/slug\/cotton-shirt-501$/);
  assert.equal(p.descriptionHtml, VARIABLE.description, "description kept from list");
  assert.equal(p.variations.length, 2, "variations kept from list when detail has none");
  assert.ok(p.gallery.includes("https://cdn.hhc.test/p/501-3.jpg"));

  m = mockFetch([{ status: 200, body: { data: [] } }]);
  await assert.rejects(new HhcClient("K", m.impl).getProductById(77), /no longer available/);
  await assert.rejects(new HhcClient("K", m.impl).getProduct("../../etc"), /Invalid HHC product/);
  assert.throws(() => new HhcClient("", m.impl), /not connected/);
});

test("client: HHC_API_BASE_URL override only accepted for a local mock server", async () => {
  const urlFor = async (override: string | undefined) => {
    if (override === undefined) delete process.env.HHC_API_BASE_URL;
    else process.env.HHC_API_BASE_URL = override;
    const m = mockFetch([{ status: 200, body: { data: [] } }]);
    await new HhcClient("K", m.impl).listCategories();
    return m.calls[0].url;
  };
  assert.ok((await urlFor("http://127.0.0.1:4555/api")).startsWith("http://127.0.0.1:4555/api/"));
  for (const bad of ["https://evil.test/api", "http://127.0.0.1.evil.test:80/api", "http://localhost/api", undefined]) {
    assert.ok((await urlFor(bad)).startsWith(HHC_API_BASE), String(bad));
  }
  delete process.env.HHC_API_BASE_URL;
});

// ---- Phase 3/4 pure helpers ----
import {
  buildHhcOrderPayload,
  isFinalHhcStatus,
  normalizePkPhone,
  parseBusinessProfiles,
  parseCheckoutPreview,
  parseCourierCities,
  parseOrderStatus,
  parseRcpOrders,
} from "../src/lib/integrations/hhc/hhc-data";
import { linesFromView, type HhcOrderView } from "../src/lib/integrations/hhc/hhc-orders";

test("parsing: cities, business profiles, checkout preview, order status, RCP", () => {
  assert.deepEqual(parseCourierCities([{ id: "2-105", cityName: "Lahore-Trax" }, { id: "bad", cityName: "X" }, { id: "1-9", cityName: "Attock-Leopard" }, { id: "2-105", cityName: "dup" }]), [
    { id: "1-9", name: "Attock-Leopard" },
    { id: "2-105", name: "Lahore-Trax" },
  ]);
  assert.deepEqual(parseBusinessProfiles({ data: [{ id: 3, bpName: "My Brand", bpDefault: true, isVerified: true }, { bpName: "no id" }] }), [{ id: 3, name: "My Brand", isDefault: true, isVerified: true }]);
  const pv = parseCheckoutPreview({ total: { subtotal: 900, shipping: 232, grand_total: 1150 }, items: [] });
  assert.equal(pv.total, 1150);
  assert.equal(pv.figures.length, 3);
  assert.equal(parseCheckoutPreview(null).total, null);
  const os = parseOrderStatus({ id: 77, order_status_name: "Booked", shipment_status_name: "In Transit", tracking_no: "TRX123", courier_name: "Trax", profit: "210" })!;
  assert.deepEqual([os.id, os.trackingNo, os.profit], [77, "TRX123", 210]);
  assert.equal(parseOrderStatus({ order_status_name: "x" }), null);
  const rcp = parseRcpOrders({ data: [{ id: 9, consignee_name: "Ali", tracking_no: "T1", rcpReason: "Customer not available", order_products: [{ name: "Polo", quantity: 2 }] }, { id: "x" }] });
  assert.deepEqual([rcp.length, rcp[0].reason, rcp[0].products[0]], [1, "Customer not available", "Polo x2"]);
});

test("phone normalising and final statuses", () => {
  for (const [i, o] of [["0300-1234567", "03001234567"], ["+92 300 1234567", "03001234567"], ["923001234567", "03001234567"], ["0092 300 1234567", "03001234567"], ["042 35761234", "04235761234"]]) assert.equal(normalizePkPhone(i), o, i);
  for (const bad of ["12345", "abc", "", "+1 202 555 0100"]) assert.equal(normalizePkPhone(bad), null, bad);
  assert.equal(isFinalHhcStatus({ orderStatus: "Delivered" }), true);
  assert.equal(isFinalHhcStatus({ orderStatus: "Return Received" }), true);
  assert.equal(isFinalHhcStatus({ orderStatus: "Cancelled" }), true);
  assert.equal(isFinalHhcStatus({ shipmentStatus: "Return In Transit" }), false);
  assert.equal(isFinalHhcStatus({ orderStatus: "Booked", shipmentStatus: "In Transit" }), false);
});

test("order payload: validated, phone normalised, sell price only for COD", () => {
  const choices = { destinationCity: "2-105", bpId: 3, shipmentType: 1 as const, paymentMethod: "cod" as const, sellPrice: 2499.6, fullName: "Ali Khan", phone: "+92 300 1234567", address: "House 5, Street 2, Model Town, Lahore" };
  const ok = buildHhcOrderPayload([{ product_id: 501, variation_id: 5012, quantity: 2 }], choices);
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.deepEqual(ok.body.products, [{ product_id: 501, variation_id: 5012, quantity: 2 }]);
    assert.equal(ok.body.phone, "03001234567");
    assert.equal(ok.body.sell_price, 2500);
  }
  const ap = buildHhcOrderPayload([{ product_id: 1, quantity: 1 }], { ...choices, paymentMethod: "ap", sellPrice: 0 });
  assert.ok(ap.ok && !("sell_price" in ap.body));
  const bad = buildHhcOrderPayload([{ product_id: 0, quantity: 0 }], { ...choices, destinationCity: "Lahore", bpId: 0, phone: "123", address: "x", sellPrice: 0 });
  assert.ok(!bad.ok && bad.errors.length >= 6);
  assert.ok(!buildHhcOrderPayload([], choices).ok);
});

test("order lines: server-resolved options win; admin may only pick offered options", () => {
  const view = {
    items: [
      { index: 0, name: "Polo", quantity: 1, lineTotal: 1350, hhcProductId: 501, options: [{ id: 5011, label: "a" }, { id: 5012, label: "b" }], selectedVariationId: 5011 },
      { index: 1, name: "Polo L", quantity: 2, lineTotal: 2860, hhcProductId: 501, options: [{ id: 5011, label: "a" }, { id: 5012, label: "b" }] },
      { index: 2, name: "Bottle", quantity: 1, lineTotal: 690, hhcProductId: 502, options: [] },
    ],
  } as unknown as HhcOrderView;
  let r = linesFromView(view, { 1: 999999 });
  assert.equal(r.errors.length, 1, "unoffered id rejected");
  r = linesFromView(view, { 1: 5012 });
  assert.deepEqual(r.lines, [
    { product_id: 501, variation_id: 5011, quantity: 1 },
    { product_id: 501, variation_id: 5012, quantity: 2 },
    { product_id: 502, quantity: 1 },
  ]);
  assert.deepEqual(r.errors, []);
});

import { orderStatusFromHhc } from "../src/lib/integrations/hhc/hhc-orders";

test("HHC status -> our order status: forward steps only; returns/cancel/hold need a person", () => {
  const t = (orderStatus: string, shipmentStatus = "") => orderStatusFromHhc({ orderStatus, shipmentStatus });
  assert.deepEqual(t("Processing").target, "processing");
  assert.deepEqual(t("Booked").target, "processing");
  assert.deepEqual(t("Ready for Pickup").target, "processing");
  assert.deepEqual(t("Arrived At HHC").target, "packed");
  assert.deepEqual(t("Dispatched From HHC").target, "shipped");
  assert.deepEqual(t("Booked", "In Transit").target, "shipped");
  assert.deepEqual(t("RCP", "Shipper Advice").target, "shipped");
  assert.deepEqual(t("Delivered").target, "delivered");
  for (const s of ["Return In Transit", "Return Received", "Canceled", "On hold", "Return - Delivered to Shipper"]) {
    const r = t(s);
    assert.equal(r.target, null, s);
    assert.equal(r.attention, s, s);
  }
  assert.deepEqual(t("Something new"), { target: null, attention: null });
});
