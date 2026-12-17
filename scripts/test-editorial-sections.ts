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
import { fashionHomepageSections, isStorefrontLayoutKey } from "../src/lib/themes/fashion-homepage";
import { SECTION_META } from "../src/app/(admin)/admin/(protected)/homepage/section-meta";
import { IMAGE_BANNER_LAYOUTS, IMAGE_TILES_LAYOUTS } from "../src/types/homepage-section";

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

test("fashion starting homepage: only known section types, ordered, tiles link to the demo categories", () => {
  const cats = [
    { name: "Apparel", slug: "apparel", image: "https://images.unsplash.com/photo-a?auto=format&fit=crop&w=600&q=80" },
    { name: "Accessories", slug: "accessories", image: "https://images.unsplash.com/photo-b?auto=format&fit=crop&w=600&q=80" },
    { name: "No picture", slug: "none" },
  ];
  const sections = fashionHomepageSections(cats);
  assert.equal(sections[0].type, "hero", "hero slides stay first");
  sections.forEach((s, i) => {
    assert.equal(s.order, i);
    assert.ok(SECTION_META[s.type], `${s.type} is a registered section type`);
  });
  const tiles = sections.find((s) => s.type === "imageTiles")!.config.items!;
  assert.deepEqual(tiles.map((t) => t.href), ["/category/apparel", "/category/accessories"]);
  assert.ok(tiles.every((t) => /w=900/.test(t.image!)), "tile pictures requested larger");
  for (const s of sections.filter((s) => s.type === "imageBanner")) {
    assert.match(s.config.imageUrl!, /^https:\/\/images\.unsplash\.com\//);
    assert.ok(IMAGE_BANNER_LAYOUTS.includes(s.config.layout as any));
  }
  assert.ok(isStorefrontLayoutKey("fashion") && isStorefrontLayoutKey("standard"));
  assert.ok(!isStorefrontLayoutKey("FASHION") && !isStorefrontLayoutKey(undefined));
});

test("wiring: renderer, customizer, installer and store wizard all know the new sections", () => {
  const home = read("src/app/HomeContent.tsx");
  for (const t of ["imageBanner", "imageTiles", "productGrid"]) assert.match(home, new RegExp(`case '${t}'`));
  const shell = read("src/app/(admin)/admin/(protected)/appearance/customize/CustomizeShell.tsx");
  assert.match(shell, /type === "imageBanner" \|\| type === "imageTiles" \|\| type === "productGrid"/);
  const installer = read("src/lib/firebase/services/theme-installer.ts");
  assert.match(installer, /opts\.homepageLayout === "fashion"/);
  assert.match(installer, /sectionsToWrite\.map/);
  const actions = read("src/app/(superadmin)/superadmin/(protected)/actions.ts");
  assert.match(actions, /isStorefrontLayoutKey\(input\.storefrontLayout\) \? input\.storefrontLayout : "standard"/);
  const wizard = read("src/app/(superadmin)/superadmin/(protected)/StoreCreationWizard.tsx");
  assert.match(wizard, /storefrontLayout,/);
});
