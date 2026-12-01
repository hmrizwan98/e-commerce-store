/**
 * Import from URL - unit + local-network tests (no Firestore, no internet):
 *  - SSRF guard (private / metadata / IPv6-mapped addresses, odd host names, redirects to private);
 *  - page parsing (JSON-LD, ProductGroup, OpenGraph, Shopify .js, WooCommerce Store API), XSS;
 *  - pricing / options -> product input.
 *   npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-url-import.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { isBlockedHostname, isPublicIp } from "../src/lib/url-import/net-guard";
import { decodeEntities, extractFromHtml, fromShopifyJson, fromWooStoreApi, mergeImported, parsePrice, type ImportedProduct } from "../src/lib/url-import/extract";
import { buildProductInput, validateUrlPricing } from "../src/lib/url-import/build-product";
import { parsePublicUrl, safeFetch, UrlImportError } from "../src/lib/url-import/safe-fetch";

test("public vs private addresses", () => {
  for (const ip of ["8.8.8.8", "1.1.1.1", "104.16.1.1", "2606:4700:4700::1111", "2a00:1450:4001::200e"]) assert.equal(isPublicIp(ip), true, ip);
  for (const ip of [
    "127.0.0.1",
    "127.1.2.3",
    "10.0.0.5",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:169.254.169.254",
    "64:ff9b::a9fe:a9fe",
    "2002:7f00:1::",
    "fe80::1",
    "fc00::1",
    "fd12:3456::1",
    "ff02::1",
    "not-an-ip",
  ])
    assert.equal(isPublicIp(ip), false, ip);
  assert.equal(isPublicIp("172.32.0.1"), true);
});

test("blocked host names and URL shapes", () => {
  for (const h of ["localhost", "api.localhost", "printer.local", "metadata.google.internal", "intranet", "2130706433", "0x7f.1", "017700000001"]) assert.equal(isBlockedHostname(h), true, h);
  for (const h of ["example.com", "shop.example.pk", "cdn.shopify.com"]) assert.equal(isBlockedHostname(h), false, h);
  const bad = ["javascript:alert(1)", "file:///etc/passwd", "ftp://x.com/a", "http://user:pw@example.com/", "http://127.0.0.1/", "http://[::1]/", "http://169.254.169.254/latest/meta-data", "http://localhost:3000/", "https://example.com:8443/", "http://10.1.1.1/x"];
  for (const u of bad) assert.throws(() => parsePublicUrl(u), UrlImportError, u);
  assert.equal(parsePublicUrl("shop.example.com/products/a#top").toString(), "https://shop.example.com/products/a");
});

test("safeFetch refuses private targets, even through a redirect", async () => {
  const server = http.createServer((req, res) => {
    if (req.url === "/redirect") {
      res.writeHead(302, { Location: "http://169.254.169.254/latest/meta-data/" });
      return res.end();
    }
    res.end("secret");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  try {
    await assert.rejects(safeFetch(`http://127.0.0.1:${port}/`), UrlImportError);
    // A public-looking name that resolves to loopback is refused at connect time (no rebinding gap).
    await assert.rejects(safeFetch(`http://localtest.me/`), UrlImportError);
  } finally {
    server.close();
  }
});

test("price and entity helpers", () => {
  assert.equal(parsePrice("Rs. 1,250.00"), 1250);
  assert.equal(parsePrice(" PKR 999 "), 999);
  assert.equal(parsePrice("free"), undefined);
  assert.equal(parsePrice(-5), undefined);
  assert.equal(decodeEntities("Tom &amp; Jerry&#39;s &#x263A;"), "Tom & Jerry's ☺");
});

const PAGE = "https://shop.example.com/p/wallet";

test("JSON-LD product inside @graph, with XSS and bad images", () => {
  const html = `<html><head><title>Ignore me</title>
  <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":"Product","name":"Leather &amp; Wallet","description":"Genuine leather.\\n\\nFits <b>8 cards</b>.","image":["/img/w1.jpg",{"url":"https://cdn.example.com/w2.jpg"},"javascript:alert(1)"],"brand":{"@type":"Brand","name":"Hide Co"},"offers":{"@type":"Offer","price":"2,499","priceCurrency":"PKR","availability":"https://schema.org/InStock"}}]}</script>
  </head><body></body></html>`;
  const p = extractFromHtml(html, PAGE);
  assert.equal(p.name, "Leather & Wallet");
  assert.equal(p.price, 2499);
  assert.equal(p.currency, "PKR");
  assert.equal(p.brand, "Hide Co");
  assert.equal(p.inStock, true);
  assert.deepEqual(p.images, ["https://shop.example.com/img/w1.jpg", "https://cdn.example.com/w2.jpg"]);
  assert.ok(p.descriptionHtml?.includes("<b>8 cards</b>"), "allow-listed formatting kept");
  assert.ok(!/<script|javascript:/i.test(JSON.stringify(p)));
});

test("ProductGroup variants and OpenGraph fallback", () => {
  const html = `<meta property="og:title" content="OG name"><meta property="og:image" content="https://cdn.example.com/og.jpg">
  <script type="application/ld+json">[{"@type":"ProductGroup","name":"Tee","hasVariant":[
    {"@type":"Product","color":"Red","size":"M","offers":{"price":1000,"priceCurrency":"PKR","availability":"InStock"}},
    {"@type":"Product","color":"Red","size":"L","offers":{"price":1200,"availability":"OutOfStock"}}]}]</script>`;
  const p = extractFromHtml(html, PAGE);
  assert.equal(p.name, "Tee");
  assert.equal(p.price, 1000);
  assert.deepEqual(p.options, [
    { name: "Color", values: ["Red"] },
    { name: "Size", values: ["M", "L"] },
  ]);
  assert.equal(p.variants?.[1].available, false);
  assert.deepEqual(p.images, ["https://cdn.example.com/og.jpg"]);

  const og = extractFromHtml(`<meta property="og:title" content="Just OG"><meta property="og:description" content="<b>hi</b> there"><meta property="product:price:amount" content="750"><meta property="og:image" content="//cdn.example.com/a.png">`, PAGE);
  assert.equal(og.name, "Just OG");
  assert.equal(og.price, 750);
  assert.deepEqual(og.images, ["https://cdn.example.com/a.png"]);
  assert.ok(og.descriptionHtml?.includes("&lt;b&gt;"));
});

test("plain HTML page with no product data (h1 + gallery + rupee price + description block)", () => {
  const html = `<html><head><title>Lip Gloss | Some Shop</title><meta name="description" content="Best shop in Pakistan"></head><body>
  <header><img src="/logo.png" alt="Some Shop"></header>
  <div class="gallery"><img src="/up/1.jpg" alt="Sugar Love Lip Gloss Set (Pack of 3)"><img data-src="/up/2.jpg" src="/loader.gif" alt="Sugar Love Lip Gloss Set (Pack of 3) back"></div>
  <h1 class="title">Sugar Love Lip Gloss Set (Pack of 3)</h1><p class="stock">In Stock</p>
  <div class="price"><del>Rs. 1,499</del> <span>Rs. 999</span></div>
  <div class="product_description"><h3>Description</h3><ul><li>Long&nbsp;lasting <script>x()</script></li></ul><div>Shiny finish, three shades.</div></div>
  <section class="related"><img src="/up/other.jpg" alt="Other thing"></section></body></html>`;
  const p = extractFromHtml(html, "https://shop.example.pk/item/lip-gloss");
  assert.equal(p.name, "Sugar Love Lip Gloss Set (Pack of 3)");
  assert.equal(p.price, 999);
  assert.equal(p.compareAtPrice, 1499);
  assert.equal(p.currency, "PKR");
  assert.equal(p.inStock, true);
  assert.deepEqual(p.images, ["https://shop.example.pk/up/1.jpg", "https://shop.example.pk/up/2.jpg"]);
  assert.ok(p.descriptionHtml?.includes("Long lasting") && p.descriptionHtml.includes("three shades"), p.descriptionHtml);
  assert.ok(!/script|Description<|Best shop/i.test(p.descriptionHtml ?? ""), p.descriptionHtml);
});

test("Shopify product JSON (prices in cents, options, default variant)", () => {
  const json = {
    title: "Steel Bottle",
    description: '<p style="color:red" onclick="x()">Keeps cold</p><script>bad()</script><img src=x onerror=alert(1)>',
    vendor: "Hydra",
    price: 150000,
    compare_at_price: 180000,
    available: true,
    images: ["//cdn.shopify.com/s/files/bottle.jpg?v=1", "//cdn.shopify.com/s/files/bottle_large.jpg?v=2", "https://cdn.shopify.com/s/files/cap.jpg"],
    options: [{ name: "Size", values: ["500ml", "1L"] }],
    variants: [
      { option1: "500ml", price: 150000, compare_at_price: 180000, available: true },
      { option1: "1L", price: 200000, available: false, featured_image: { src: "https://cdn.shopify.com/s/files/cap.jpg" } },
    ],
  };
  const p = fromShopifyJson(json, "https://shop.example.com/products/steel-bottle")!;
  assert.equal(p.price, 1500);
  assert.equal(p.compareAtPrice, 1800);
  assert.equal(p.brand, "Hydra");
  assert.equal(p.descriptionHtml, "<p>Keeps cold</p>");
  assert.equal(p.images?.length, 2, "size-suffixed duplicate removed");
  assert.deepEqual(p.options, [{ name: "Size", values: ["500ml", "1L"] }]);
  assert.equal(p.variants?.[1].price, 2000);
  assert.equal(p.variants?.[1].available, false);

  const simple = fromShopifyJson({ title: "Mug", price: 50000, options: [{ name: "Title", values: ["Default Title"] }], variants: [{ option1: "Default Title", price: 50000 }] }, PAGE)!;
  assert.equal(simple.variants?.length, 0);
  assert.equal(simple.price, 500);
  assert.equal(fromShopifyJson({ nope: 1 }, PAGE), null);

  // Collection products.json: decimal-string prices, body_html, no product-level price.
  const fromCollection = fromShopifyJson(
    {
      title: "Lawn Suit",
      handle: "lawn-suit",
      body_html: "<p>3 piece</p>",
      options: [{ name: "Size", values: ["S", "M"] }],
      images: [{ src: "https://cdn.shopify.com/s/files/lawn.jpg" }],
      variants: [
        { option1: "S", price: "4990.00", compare_at_price: "6990.00", available: true },
        { option1: "M", price: "4490.00", compare_at_price: null, available: true },
      ],
    },
    "https://shop.example.com/products/lawn-suit"
  )!;
  assert.equal(fromCollection.price, 4490);
  assert.equal(fromCollection.descriptionHtml, "<p>3 piece</p>");
  assert.equal(fromCollection.variants?.[0].price, 4990);
  assert.equal(fromCollection.variants?.[0].compareAtPrice, 6990);
  assert.deepEqual(fromCollection.images, ["https://cdn.shopify.com/s/files/lawn.jpg"]);
});

test("WooCommerce Store API (minor units, slug -> option name)", () => {
  const item = {
    name: "Cotton Kurta",
    description: "<p>Soft cotton</p>",
    prices: { price: "250000", regular_price: "300000", currency_code: "PKR", currency_minor_unit: 2 },
    images: [{ src: "https://shop.example.pk/wp-content/uploads/kurta.jpg" }],
    is_in_stock: true,
    attributes: [{ name: "Size", has_variations: true, terms: [{ name: "Small" }, { name: "Extra Large" }] }],
    variations: [{ id: 1, attributes: [{ name: "Size", value: "small" }] }, { id: 2, attributes: [{ name: "Size", value: "extra-large" }] }],
  };
  const p = fromWooStoreApi([item], PAGE)!;
  assert.equal(p.price, 2500);
  assert.equal(p.compareAtPrice, 3000);
  assert.equal(p.currency, "PKR");
  assert.deepEqual(
    p.variants?.map((v) => v.selections.Size),
    ["Small", "Extra Large"]
  );
});

function sample(over: Partial<ImportedProduct> = {}): ImportedProduct {
  return mergeImported(
    "https://shop.example.com/products/tee",
    {
      platform: "shopify",
      name: "Tee",
      descriptionHtml: "<p>Nice tee</p>",
      images: ["https://cdn.example.com/1.jpg", "https://cdn.example.com/2.jpg"],
      price: 1000,
      compareAtPrice: 1400,
      options: [{ name: "Size", values: ["M", "L"] }],
      variants: [
        { selections: { Size: "M" }, price: 1000, available: true },
        { selections: { Size: "L" }, price: 1200, available: false, image: "https://cdn.example.com/2.jpg" },
      ],
      ...over,
    },
    {}
  );
}

test("set price keeps the website's gap between options; sold-out = 0 stock", () => {
  const src = sample();
  const map = new Map(src.images.map((u, i) => [u, `https://res.cloudinary.com/x/${i}.webp`]));
  const { input, warnings } = buildProductInput(src, {
    name: "  My Tee  ",
    slug: "my-tee",
    status: "active",
    categoryId: "cat1",
    pricing: { mode: "set", price: 900, compareAtPrice: 1300 },
    stock: 7,
    includeVariants: true,
    images: [map.get(src.images[0])!],
    imageMap: map,
  });
  assert.equal(input.name, "My Tee");
  assert.equal(input.hasVariants, true);
  assert.deepEqual(
    input.variants.map((v) => [v.attributeSelections.Size, v.price, v.stock, v.compareAtPrice]),
    [
      ["M", 900, 7, 1300],
      ["L", 1100, 0, 1500],
    ]
  );
  assert.equal(input.variants[1].image, "https://res.cloudinary.com/x/1.webp");
  assert.equal(input.price, 900);
  assert.equal(input.stock, 7);
  assert.deepEqual(input.categoryIds, ["cat1"]);
  assert.deepEqual(input.attributes[0].values, ["M", "L"]);
  assert.ok(warnings.some((w) => w.includes("0 stock")));
});

test("markup pricing, no options, currency warning", () => {
  const src = sample({ currency: "USD" });
  const { input, warnings } = buildProductInput(src, {
    name: "",
    slug: "tee",
    status: "draft",
    pricing: { mode: "markup", type: "percent", value: 25 },
    stock: 3,
    includeVariants: false,
    images: [],
    imageMap: new Map(),
  });
  assert.equal(input.name, "Tee");
  assert.equal(input.hasVariants, false);
  assert.equal(input.price, 1250);
  assert.equal(input.compareAtPrice, 1400);
  assert.ok(warnings.some((w) => w.includes("USD")));
  assert.ok(warnings.some((w) => w.includes("No pictures")));
  assert.equal(validateUrlPricing({ mode: "markup", type: "percent", value: 10 }, undefined), "No price was found on that page - open it and type your price.");
  assert.equal(validateUrlPricing({ mode: "set", price: 0 }, 100), "Enter your selling price.");
  assert.equal(validateUrlPricing({ mode: "set", price: 500 }, undefined), null);
});
