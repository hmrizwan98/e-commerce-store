/**
 * Theme Customizer Global Settings -> storefront wiring (pure; no Firestore, no browser).
 * Run: npx tsx --test scripts/test-theme-settings.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { compileThemeToCssText } from "../src/lib/theme/theme-compiler";
import { THEME_PRESETS } from "../src/lib/theme/theme-presets";
import { patchNeedsPreviewReload } from "../src/lib/theme/preview-reload";
import { contrastRatio, darkPalette, isStoreDark } from "../src/lib/theme/dark-mode";
import { GRID_GAP_SIDEBAR, GRID_GAP_WIDE, themeGridColsClass, themeListingColsClass } from "../src/lib/theme/grid";
import { isLoadableFontKey, LOADABLE_FONT_KEYS } from "../src/lib/theme/font-keys";
import type { SystemThemeConfig } from "../src/lib/theme/theme-types";

const luxury = THEME_PRESETS["premium-luxury"] as SystemThemeConfig;
const minimal = THEME_PRESETS["modern-minimal"] as SystemThemeConfig;
const cssVar = (css: string, name: string) => css.match(new RegExp(`--${name}: ([^;]+);`))?.[1]?.trim();

test("button settings: no override rules at the defaults (pixel-identical), rules when changed", () => {
  const neutral = compileThemeToCssText(luxury);
  assert.doesNotMatch(neutral, /nc-btn-theme-size|nc-btn-theme-weight|\.ttnc-ButtonPrimary \{/);
  const css = compileThemeToCssText({
    ...luxury,
    buttons: { ...luxury.buttons, paddingX: 30, paddingY: 10, heightPx: 52, border: true },
    typography: { ...luxury.typography, buttonWeight: 700 },
  });
  assert.match(css, /\.nc-Button\.nc-btn-theme-size \{ padding: 8px 20px; \}/); // phone: y-2, x*2/3
  assert.match(css, /@media \(min-width: 640px\) \{ \.nc-Button\.nc-btn-theme-size \{ padding: 10px 30px; \} \}/);
  assert.match(css, /\.nc-Button\.nc-btn-theme-size \{ min-height: 52px; \}/);
  assert.match(css, /\.nc-Button\.nc-btn-theme-weight \{ font-weight: 700; \}/);
  assert.match(css, /\.ttnc-ButtonPrimary \{ border: 1px solid/);
  assert.equal(cssVar(css, "btn-padding-x"), "30px");
  assert.equal(cssVar(css, "btn-height"), "52px");
});

test("card settings compile, including the border toggle", () => {
  const on = compileThemeToCssText({ ...luxury, cards: { ...luxury.cards, border: true, spacingPx: 20, shadow: "md", radius: "lg" } });
  assert.equal(cssVar(on, "card-border"), "1px solid var(--border)");
  assert.equal(cssVar(on, "card-spacing"), "20px");
  assert.equal(cssVar(on, "card-radius"), "0.75rem");
  assert.match(cssVar(on, "card-shadow") ?? "", /rgba/);
  const off = compileThemeToCssText({ ...luxury, cards: { ...luxury.cards, border: false } });
  assert.equal(cssVar(off, "card-border"), "1px solid transparent");
});

test("typography and layout values compile", () => {
  const css = compileThemeToCssText({
    ...luxury,
    typography: { ...luxury.typography, baseFontSizePx: 18, lineHeight: 1.7, bodyWeight: 500 },
    layout: { ...luxury.layout, containerWidthPx: 1440, gridGapPx: 32, sectionPaddingPx: 64, sectionMarginPx: 80 },
  });
  assert.equal(cssVar(css, "base-font-size"), "18px");
  assert.equal(cssVar(css, "line-height"), "1.7");
  assert.equal(cssVar(css, "body-weight"), "500");
  assert.equal(cssVar(css, "container-width"), "1440px");
  assert.equal(cssVar(css, "grid-gap"), "32px");
  assert.equal(cssVar(css, "section-padding"), "64px");
  assert.equal(cssVar(css, "section-margin"), "80px");
});

test("dark mode: only the admin's mode 'dark' makes the store dark (legacy enabled flag ignored)", () => {
  const off = compileThemeToCssText({ ...luxury, darkMode: { mode: "light" } });
  assert.doesNotMatch(off, /\.dark \{/);
  // Old "let visitors switch" flag (a preset used to set it) must NOT turn a store dark.
  assert.doesNotMatch(compileThemeToCssText({ ...luxury, darkMode: { enabled: true } }), /\.dark \{/);
  assert.equal(isStoreDark({ darkMode: { enabled: true } }), false);
  assert.equal(isStoreDark({ darkMode: { mode: "dark" } }), true);
  assert.equal(isStoreDark(null), false);

  const on = compileThemeToCssText({ ...luxury, darkMode: { mode: "dark" }, darkColors: { primary: "#ff0000" } });
  const dark = on.slice(on.indexOf(".dark {"));
  assert.match(dark, /color-scheme: dark;/);
  assert.match(dark, /--c-primary-500: /);
  assert.match(dark, /--background: #121212;/);
  // Every colour the storefront reads gets a dark value - nothing is left on the light palette.
  for (const v of ["surface", "card", "border", "heading", "text", "muted", "header-bg", "footer-bg", "top-bar-bg", "btn-bg", "btn-hover-bg", "btn-text", "link", "link-hover"]) {
    assert.match(dark, new RegExp(`--${v}: #[0-9a-f]{6};`), `dark --${v}`);
  }
  assert.doesNotMatch(dark, /c-primary-600-override/);
});

test("switching Light -> Dark -> Light keeps the admin's light colours exactly", () => {
  const custom = { ...luxury, colors: { ...luxury.colors, primary: "#e11d48", background: "#fff7ed", heading: "#3b0764", buttonBackground: "#be123c" } };
  const light = compileThemeToCssText({ ...custom, darkMode: { mode: "light" } });
  const dark = compileThemeToCssText({ ...custom, darkMode: { mode: "dark" } });
  const backToLight = compileThemeToCssText({ ...custom, darkMode: { mode: "light" } });
  const rootOf = (css: string) => css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")) + 1);
  assert.equal(rootOf(dark), rootOf(light), "dark mode only ADDS a .dark block - the light :root block is untouched");
  assert.equal(backToLight, light);
  assert.match(rootOf(backToLight), /--background: #fff7ed;/);
  assert.match(rootOf(backToLight), /--btn-bg: #be123c;/);
});

test("dark palette: unreadable saved dark colours are replaced (live case: black text, white footer/borders)", () => {
  const fb = { primary: "#0284c7", link: "#0284c7", linkHover: "#0369a1", button: "#0f172a", buttonHover: "#1e293b", buttonText: "#f8fafc" };
  // The values a live store had saved: near-black body text, white border + footer, grey header.
  const saved = { background: "#171717", card: "#171717", text: "#0d0c0c", border: "#ffffff", footerBackground: "#ffffff", headerBackground: "#7d7d7d" };
  const d = darkPalette({ buttonBackground: "#fcfcfc", buttonHoverBackground: "#292524" }, saved, fb);
  assert.ok(contrastRatio(d.text, d.background) >= 4.5, "body text readable");
  assert.ok(contrastRatio(d.heading, d.footerBg) >= 7, "footer dark");
  assert.ok(contrastRatio(d.heading, d.headerBg) >= 7, "header dark");
  const borderCr = contrastRatio(d.border, d.background);
  assert.ok(borderCr >= 1.15 && borderCr <= 3, "border subtle");
  assert.deepEqual([...d.adjusted].sort(), ["border", "footerBackground", "headerBackground", "text"]);
  assert.equal(d.background, "#171717", "a good saved colour is kept");
  // Hover stays close to the (light) button, not a dark brown from the light theme.
  assert.ok(contrastRatio(d.btnHover, d.background) >= 3, "button hover visible");
  // Good custom colours are respected and not reported.
  const fine = darkPalette({}, { text: "#d4d4d4", footerBackground: "#0b1320", border: "#333333" }, fb);
  assert.equal(fine.text, "#d4d4d4");
  assert.equal(fine.footerBg, "#0b1320");
  assert.deepEqual(fine.adjusted, []);
});

test("dark palette: stays readable - dark buttons flip light, links/brand lightened, admin picks win", () => {
  const fb = { primary: "#0284c7", link: "#0284c7", linkHover: "#0369a1", button: "#0f172a", buttonHover: "#1e293b", buttonText: "#f8fafc" };
  // Navy/black button (the default) would vanish on a dark page -> light button, dark text.
  const d = darkPalette({ buttonBackground: "#0f172a", buttonText: "#f8fafc", link: "#1e3a8a", primary: "#78350f" }, {}, fb);
  assert.ok(contrastRatio(d.btnBg, d.background) >= 3, "button visible on the page");
  assert.ok(contrastRatio(d.btnText, d.btnBg) >= 4.5, "button text readable");
  assert.ok(contrastRatio(d.link, d.background) >= 4.5, "links readable");
  assert.ok(contrastRatio(d.heading, d.background) >= 7 && contrastRatio(d.text, d.background) >= 7 && contrastRatio(d.muted, d.background) >= 4.5);
  assert.ok(contrastRatio(d.primary, d.background) >= 3, "dark brown brand colour lightened");
  // A bright brand button stays the brand colour.
  const brand = darkPalette({ buttonBackground: "#e11d48", buttonText: "#ffffff" }, {}, fb);
  assert.equal(brand.btnBg, "#e11d48");
  // Admin's own dark colours win; empty string = automatic.
  const picked = darkPalette({}, { background: "#000000", buttonBackground: "#22c55e", buttonText: "#052e16", card: "" }, fb);
  assert.equal(picked.background, "#000000");
  assert.equal(picked.btnBg, "#22c55e");
  assert.equal(picked.btnText, "#052e16");
  assert.match(picked.card, /^#[0-9a-f]{6}$/);
  // Card/surface differ from the page so sections and cards don't melt into it.
  assert.notEqual(d.surface, d.background);
});

test("unsafe colour input never reaches CSS", () => {
  const css = compileThemeToCssText({ ...luxury, colors: { ...luxury.colors, background: "red;}</style><script>" } });
  assert.doesNotMatch(css, /script/);
  assert.equal(cssVar(css, "background"), "#ffffff");
});

test("Default Theme presets keep today's storefront look with the newly wired settings", () => {
  for (const p of [luxury, minimal]) {
    assert.equal(p.typography.lineHeight, 1.5, `${p.presetId} line height = old text-base 1.5`);
    assert.equal(p.buttons.paddingX, 24, `${p.presetId} button padding x = old px-6`);
    assert.equal(p.buttons.paddingY, 14, `${p.presetId} button padding y = old py-3.5`);
    assert.equal(p.buttons.border, false, `${p.presetId} no button border`);
    assert.equal(p.buttons.heightPx, 44, `${p.presetId} button min-height <= natural height`);
    assert.equal(p.layout.containerWidthPx, 1280);
    assert.equal(p.layout.gridGapPx, 24);
    assert.equal(p.layout.sectionPaddingPx, 96);
    assert.equal(p.layout.sectionMarginPx, 96);
    assert.equal(p.cards.applyToProductCards ?? false, false, "card overrides are opt-in");
    assert.deepEqual(p.darkColors ?? {}, {}, `${p.presetId} dark colours are automatic`);
    assert.notEqual(p.darkMode?.mode, "dark", `${p.presetId} presets never turn a store dark`);
  }
  assert.equal(luxury.typography.headingFont, luxury.typography.bodyFont, "headings looked like the body font before the font fix");
});

test("the presets are never mutated by a resolver (deep copies)", () => {
  const before = JSON.stringify(THEME_PRESETS["premium-luxury"]);
  compileThemeToCssText(THEME_PRESETS["premium-luxury"] as SystemThemeConfig);
  assert.equal(JSON.stringify(THEME_PRESETS["premium-luxury"]), before);
});

test("preview reload: CSS-only edits update live, component edits reload", () => {
  assert.equal(patchNeedsPreviewReload({ colors: { primary: "#000000" } }), false);
  assert.equal(patchNeedsPreviewReload({ typography: { lineHeight: 1.6 } }), false);
  assert.equal(patchNeedsPreviewReload({ buttons: { paddingX: 20 } }), false);
  assert.equal(patchNeedsPreviewReload({ cards: { applyToProductCards: true } }), false);
  assert.equal(patchNeedsPreviewReload({ darkMode: { mode: "dark" } }), false);
  assert.equal(patchNeedsPreviewReload({ productCard: { imageRadius: "lg" } } as never), false);
  assert.equal(patchNeedsPreviewReload({ productCard: { variant: "minimal" } } as never), true);
  assert.equal(patchNeedsPreviewReload({ collection: { gridColumnsDesktop: 4 } }), true);
  assert.equal(patchNeedsPreviewReload({ popup: { enabled: true } }), false); // chrome: rendered live in the preview
  assert.equal(patchNeedsPreviewReload({ cart: { itemLayout: "compact" } }), true);
  assert.equal(patchNeedsPreviewReload({ presetId: "modern-minimal" } as never), true);
});

test("grid columns and gaps", () => {
  assert.equal(themeGridColsClass(3, 2), "grid-cols-2 sm:grid-cols-2 lg:grid-cols-3");
  assert.equal(themeGridColsClass(5, 1), "grid-cols-1 sm:grid-cols-2 lg:grid-cols-5");
  // Listings keep their own 2/3/4 layout until the admin sets columns explicitly.
  assert.equal(themeListingColsClass(undefined), "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4");
  assert.equal(themeListingColsClass({ gridColumnsDesktop: 2 }), "grid-cols-2 sm:grid-cols-2 lg:grid-cols-2");
  // Default 24px reproduces the old gap-x-6 gap-y-8 / gap-x-8 gap-y-10 exactly.
  assert.match(GRID_GAP_SIDEBAR, /gap-x-\[var\(--grid-gap,24px\)\]/);
  assert.match(GRID_GAP_WIDE, /\+_8px/);
});

test("fonts: CSS var names match next/font declarations; branding font is validated", () => {
  const src = fs.readFileSync("src/lib/theme/fonts.ts", "utf8") + fs.readFileSync("src/lib/theme/default-font.ts", "utf8");
  const declared = new Set(Array.from(src.matchAll(/variable: "(--font-[a-z-]+)"/g)).map((m) => m[1]));
  const used = Array.from(src.matchAll(/cssVar: "(--font-[a-z-]+)"/g)).map((m) => m[1]);
  assert.equal(used.length, LOADABLE_FONT_KEYS.length);
  for (const v of used) assert.ok(declared.has(v), `${v} is declared by next/font`);
  // The layout must reference the CSS variable NAME, never next/font's generated class.
  const layout = fs.readFileSync("src/app/layout.tsx", "utf8");
  assert.match(layout, /var\(\$\{bodyFont\.cssVar\}\)/);
  assert.doesNotMatch(layout, /var\(\$\{bodyFont\.variable\}\)/);
  assert.equal(isLoadableFontKey("inter"), true);
  assert.equal(isLoadableFontKey("Inter"), false);
  assert.equal(isLoadableFontKey("Comic Sans"), false);
});
