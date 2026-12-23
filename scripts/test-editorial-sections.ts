/**
 * Image-led homepage sections (imageBanner, imageTiles, productGrid) and the
 * "Fashion / Editorial" starting homepage chosen at store creation.
 *
 * Run: npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-editorial-sections.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { safeHref, pickLayout, aspectClass } from "../src/components/editorial/editorial-utils";
import {
  FASHION_CATEGORIES,
  FASHION_HERO_BANNERS,
  FASHION_PRODUCTS,
  fashionHomepageSections,
  fashionPrice,
  isStorefrontLayoutKey,
} from "../src/lib/themes/fashion-homepage";
import { SECTION_META } from "../src/app/(admin)/admin/(protected)/homepage/section-meta";
import { IMAGE_BANNER_LAYOUTS, IMAGE_TILES_LAYOUTS, PRODUCT_GRID_LAYOUTS } from "../src/types/homepage-section";

// Outside `next build` next/image takes its config from this context; mirror next.config's
// "any https host" pattern so remote merchant pictures render here too.
const { imageConfigDefault } = require("next/dist/shared/lib/image-config");
const { ImageConfigContext } = require("next/dist/shared/lib/image-config-context.shared-runtime");
const IMAGE_CONFIG = { ...imageConfigDefault, remotePatterns: [{ protocol: "https", hostname: "**" }] };
const render = (type: unknown, props: Record<string, unknown>) =>
  renderToStaticMarkup(
    React.createElement(ImageConfigContext.Provider, { value: IMAGE_CONFIG }, React.createElement(type as any, props))
  );
const SectionImageBanner = require("../src/components/editorial/SectionImageBanner").default;
const SectionImageTiles = require("../src/components/editorial/SectionImageTiles").default;

const root = path.resolve(__dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

test("merchant links: only site paths, anchors and http(s) become links", () => {
  assert.equal(safeHref("/collection"), "/collection");
  assert.equal(safeHref("https://example.com/x"), "https://example.com/x");
  assert.equal(safeHref("#top"), "#top");
  assert.equal(safeHref("javascript:alert(1)"), undefined);
  assert.equal(safeHref(" JavaScript:alert(1)"), undefined);
  assert.equal(safeHref("//evil.example"), undefined);
  assert.equal(safeHref("data:text/html,x"), undefined);
  assert.equal(safeHref(""), undefined);
  assert.equal(safeHref(undefined), undefined);
});

test("unknown layout values fall back to the first layout; picture shapes map to classes", () => {
  assert.equal(pickLayout("mosaic", IMAGE_TILES_LAYOUTS), "mosaic");
  assert.equal(pickLayout("nonsense", IMAGE_TILES_LAYOUTS), "grid");
  assert.equal(pickLayout(undefined, IMAGE_BANNER_LAYOUTS), "full");
  assert.equal(aspectClass(undefined), "aspect-[2/3]");
  assert.equal(aspectClass("square"), "aspect-square");
  assert.equal(aspectClass("landscape"), "aspect-[4/3]");
});

test("image banner: every layout renders, text-only fallback, nothing when empty, unsafe link dropped", () => {
  const base = { image: "https://img.example/a.jpg", heading: "Winter Edit", buttonText: "Shop", buttonHref: "/collection" };
  for (const layout of IMAGE_BANNER_LAYOUTS) {
    const html = render(SectionImageBanner, { ...base, layout });
    assert.match(html, /Winter Edit/, layout);
    assert.match(html, /href="\/collection"/, layout);
    assert.match(html, /<img/, layout);
  }
  const full = render(SectionImageBanner, { ...base, layout: "full" });
  assert.match(full, /w-screen/, "full layout runs edge to edge");
  const textOnly = render(SectionImageBanner, { heading: "Only text", layout: "full" });
  assert.match(textOnly, /Only text/);
  assert.doesNotMatch(textOnly, /<img/);
  assert.equal(render(SectionImageBanner, { layout: "full" }), "");
  const bad = render(
    SectionImageBanner, { ...base, layout: "full", buttonHref: "javascript:alert(1)" }
  );
  assert.doesNotMatch(bad, /javascript:/);
  // Separate phone picture: both images present, each hidden on the other screen size.
  const withMobile = render(
    SectionImageBanner, { ...base, mobileImage: "https://img.example/m.jpg", layout: "full" }
  );
  assert.match(withMobile, /hidden sm:block/);
  assert.match(withMobile, /sm:hidden/);
});

test("image tiles: grid / mosaic / carousel render every tile; no tiles -> nothing", () => {
  const tiles = [1, 2, 3, 4, 5].map((i) => ({ id: String(i), image: `https://img.example/${i}.jpg`, title: `Tile ${i}`, href: `/category/c${i}` }));
  for (const layout of IMAGE_TILES_LAYOUTS) {
    const html = render(SectionImageTiles, { tiles, layout, heading: "Shop by Collection" });
    assert.match(html, /Shop by Collection/, layout);
    for (const t of tiles) assert.ok(html.includes(t.title), `${layout} shows ${t.title}`);
  }
  assert.equal(render(SectionImageTiles, { tiles: [], layout: "grid" }), "");
  const unsafe = render(
    SectionImageTiles, { tiles: [{ id: "x", image: "https://img.example/x.jpg", title: "X", href: "javascript:alert(1)" }], layout: "grid" }
  );
  assert.doesNotMatch(unsafe, /javascript:/);
  assert.doesNotMatch(unsafe, /<a /, "a tile with an unsafe link is not a link at all");
});

test("fashion starting homepage: only known section types, ordered, tiles link to the categories", () => {
  const cats = [...FASHION_CATEGORIES, { name: "No picture", slug: "none" }];
  const sections = fashionHomepageSections(cats);
  assert.equal(sections[0].type, "hero", "hero slides stay first");
  sections.forEach((s, i) => {
    assert.equal(s.order, i);
    assert.ok(SECTION_META[s.type], `${s.type} is a registered section type`);
  });
  const tilesSection = sections.find((s) => s.type === "imageTiles")!;
  const tiles = tilesSection.config.items!;
  assert.deepEqual(tiles.map((t) => t.href), FASHION_CATEGORIES.map((c) => `/category/${c.slug}`), "a category without a picture gets no tile");
  assert.equal(tilesSection.config.layout, "carousel");
  assert.equal(tilesSection.config.labelStyle, "pill");
  for (const s of sections.filter((s) => s.type === "imageBanner")) {
    assert.match(s.config.imageUrl!, /^https:\/\/images\.pexels\.com\//);
    assert.ok(IMAGE_BANNER_LAYOUTS.includes(s.config.layout as any));
  }
  for (const s of sections.filter((s) => s.type === "productGrid")) {
    assert.ok(PRODUCT_GRID_LAYOUTS.includes(s.config.layout as any));
    assert.equal(s.config.fullWidth, true);
    assert.equal(s.config.headingAlign, "left");
  }
  assert.ok(isStorefrontLayoutKey("fashion") && isStorefrontLayoutKey("standard"));
  assert.ok(!isStorefrontLayoutKey("FASHION") && !isStorefrontLayoutKey(undefined));
});

test("fashion demo catalogue: model photos, valid categories, sane prices", () => {
  assert.ok(FASHION_PRODUCTS.length >= 8);
  const skus = new Set<string>();
  for (const p of FASHION_PRODUCTS) {
    assert.ok(p.images.length >= 1 && p.images.every((u) => /^https:\/\/images\.pexels\.com\/photos\/\d+\//.test(u)), p.name);
    assert.ok(FASHION_CATEGORIES[p.categoryIndex], `${p.name} category`);
    assert.ok(p.pricePkr > 0);
    if (p.compareAtPkr) assert.ok(p.compareAtPkr > p.pricePkr && p.isOnSale, `${p.name} sale price`);
    assert.ok(!skus.has(p.sku)); skus.add(p.sku);
  }
  for (const [flag, label] of [["isNewArrival", "New Arrivals"], ["isBestSeller", "Bestsellers"], ["isFeatured", "Featured"]] as const) {
    assert.ok(FASHION_PRODUCTS.filter((p) => p[flag]).length >= 4, `${label} row has products`);
  }
  assert.equal(FASHION_HERO_BANNERS.length, 3);
  assert.equal(fashionPrice(8990, "PKR"), 8990);
  assert.equal(fashionPrice(8990, undefined), 8990);
  assert.equal(fashionPrice(8990, "usd"), 32);
  assert.equal(fashionPrice(100, "USD"), 5, "never below 5");
});

test("image tiles: pill labels and a swipe row with arrows", () => {
  const html = render(SectionImageTiles, {
    heading: "Shop by Collection",
    headingAlign: "left",
    layout: "carousel",
    labelStyle: "pill",
    fullWidth: true,
    columns: 3,
    tiles: [
      { id: "1", image: "https://images.pexels.com/photos/1/pexels-photo-1.jpeg", title: "Lawn", href: "/category/lawn" },
      { id: "2", image: "https://images.pexels.com/photos/2/pexels-photo-2.jpeg", title: "Formals", href: "/category/formals" },
    ],
  });
  assert.match(html, /rounded-full[^"]*"[^>]*>Lawn</, "title as a pill on the picture");
  assert.match(html, /role="region" aria-label="Shop by Collection"/, "carousel region");
  assert.match(html, /uppercase/, "left heading style");
  assert.match(html, /href="\/category\/formals"/);
});

test("wiring: renderer, customizer, installer and store wizard all know the new sections", () => {
  const home = read("src/app/HomeContent.tsx");
  for (const t of ["imageBanner", "imageTiles", "productGrid"]) assert.match(home, new RegExp(`case '${t}'`));
  const shell = read("src/app/(admin)/admin/(protected)/appearance/customize/CustomizeShell.tsx");
  assert.match(shell, /type === "imageBanner" \|\| type === "imageTiles" \|\| type === "productGrid"/);
  const installer = read("src/lib/firebase/services/theme-installer.ts");
  assert.match(installer, /opts\.homepageLayout === "fashion"/);
  assert.match(installer, /sectionsToWrite\.map/);
  assert.match(installer, /variant: "lookbook"/);
  assert.match(installer, /isFashion \? FASHION_CATEGORIES/);
  assert.match(installer, /isFashion (\|\| isCatalogue )?\? \[\] : preset\.promoBanners/);
  assert.match(read("src/components/theme/ThemeProductCardAdapter.tsx"), /case "lookbook":/);
  assert.match(read("src/app/HomeContent.tsx"), /pickLayout\(section\.config\.layout, PRODUCT_GRID_LAYOUTS\)/);
  const actions = read("src/app/(superadmin)/superadmin/(protected)/actions.ts");
  assert.match(actions, /isStorefrontLayoutKey\(input\.storefrontLayout\)\s*\?\s*input\.storefrontLayout\s*:\s*"standard"/);
  // Catalogue websites always get the catalogue homepage, whatever layout was picked.
  assert.match(actions, /input\.storeMode === "catalogue"\s*\?\s*"catalogue"/);
  const wizard = read("src/app/(superadmin)/superadmin/(protected)/StoreCreationWizard.tsx");
  assert.match(wizard, /storefrontLayout,/);
});

test("catalogue website content: every machine has photos, specs and a category; sections are valid", async () => {
  const cat = await import("../src/lib/themes/catalogue-homepage");
  assert.ok(cat.CATALOGUE_PRODUCTS.length >= 8);
  for (const p of cat.CATALOGUE_PRODUCTS) {
    assert.ok(p.images.length >= 1 && p.images.every((u) => /^https:\/\/images\.pexels\.com\//.test(u)), `${p.name} photos`);
    assert.ok(p.specs.length >= 2, `${p.name} specs`);
    assert.ok(cat.CATALOGUE_CATEGORIES[p.categoryIndex], `${p.name} category`);
  }
  const sections = cat.catalogueHomepageSections(cat.CATALOGUE_CATEGORIES.map((c) => ({ name: c.name, slug: c.slug, image: c.image })));
  assert.ok(sections.length >= 4);
  for (const s of sections) assert.ok(s.type in SECTION_META, `known section type ${s.type}`);
});
