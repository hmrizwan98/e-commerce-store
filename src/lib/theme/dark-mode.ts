/**
 * Store colour mode. The ADMIN picks it (Customizer -> Colors -> Website color mode); shoppers
 * can't change it. "dark" -> the root layout renders <html class="dark"> on the server (no
 * flash) and the theme compiler emits a full `.dark { ... }` palette.
 *
 * `darkMode.enabled` is the OLD "let visitors switch" flag (some presets set it to true). It is
 * ignored on purpose: only `mode: "dark"` makes a store dark, so no store turns dark by itself.
 *
 * Pure (no server imports) - used by the layout, the compiler, the customizer preview and tests.
 */

import { isValidHex } from "./color-scale";

export type StoreColorMode = "light" | "dark";

export function storeColorMode(theme: { darkMode?: { mode?: unknown; enabled?: unknown } | null } | null | undefined): StoreColorMode {
  return theme?.darkMode?.mode === "dark" ? "dark" : "light";
}

export function isStoreDark(theme: { darkMode?: { mode?: unknown; enabled?: unknown } | null } | null | undefined): boolean {
  return storeColorMode(theme) === "dark";
}

function full(hex: string): string {
  const h = hex.replace("#", "");
  return h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
}

function rgb(hex: string): [number, number, number] {
  const h = full(hex);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function toHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio (1 - 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** a -> b by t (0..1). */
export function mixHex(a: string, b: string, t: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

/** The colour, lightened just enough to read on a dark background (keeps its hue). */
export function readableOnDark(hex: string, bg: string, min = 4.5): string {
  for (let t = 0; t <= 1; t += 0.1) {
    const c = mixHex(hex, "#ffffff", t);
    if (contrastRatio(c, bg) >= min) return c;
  }
  return "#ffffff";
}

/** Black or white text - whichever reads better on `bg`. */
export function textOn(bg: string): string {
  return contrastRatio("#ffffff", bg) >= contrastRatio("#111111", bg) ? "#ffffff" : "#111111";
}

type LightColors = Partial<Record<"primary" | "link" | "linkHover" | "buttonBackground" | "buttonHoverBackground" | "buttonText", string>>;
export type DarkColorInput = Partial<
  Record<
    | "primary"
    | "background"
    | "surface"
    | "card"
    | "border"
    | "heading"
    | "text"
    | "mutedText"
    | "headerBackground"
    | "footerBackground"
    | "topBarBackground"
    | "link"
    | "buttonBackground"
    | "buttonText",
    string
  >
>;

/** Built-in dark look - neutral greys that work with every brand colour. */
export const DARK_DEFAULTS = {
  background: "#121212",
  surface: "#1c1c1c",
  card: "#1c1c1c",
  border: "#2e2e2e",
  heading: "#fafafa",
  text: "#e5e5e5",
  mutedText: "#a3a3a3",
  topBarBackground: "#0a0a0a",
} as const;

const ok = (v: string | undefined): v is string => isValidHex(v);

/**
 * Every colour variable the storefront reads, for dark mode. Admin-picked dark colours win;
 * anything not picked is derived so it stays readable: a dark (e.g. black/navy) button turns
 * light, links/brand colours are lightened until they pass contrast on the dark background.
 */
export function darkPalette(light: LightColors, dark: DarkColorInput, fallback: { primary: string; link: string; linkHover: string; button: string; buttonHover: string; buttonText: string }) {
  const bg = ok(dark.background) ? dark.background : DARK_DEFAULTS.background;
  const card = ok(dark.card) ? dark.card : DARK_DEFAULTS.card;
  const surface = ok(dark.surface) ? dark.surface : mixHex(bg, "#ffffff", 0.05);

  const lightBtn = ok(light.buttonBackground) ? light.buttonBackground : ok(light.primary) ? light.primary : fallback.button;
  const lightBtnHover = ok(light.buttonHoverBackground) ? light.buttonHoverBackground : lightBtn;
  // A button that disappears on the dark page (black / navy) is flipped to a light one.
  const invisible = contrastRatio(lightBtn, bg) < 3;
  const btnBg = ok(dark.buttonBackground) ? dark.buttonBackground : invisible ? "#f5f5f5" : lightBtn;
  const btnHover = ok(dark.buttonBackground) ? mixHex(dark.buttonBackground, textOn(dark.buttonBackground) === "#ffffff" ? "#ffffff" : "#000000", 0.12) : invisible ? "#e5e5e5" : lightBtnHover;
  const btnText = ok(dark.buttonText) ? dark.buttonText : invisible ? "#111111" : ok(light.buttonText) && contrastRatio(light.buttonText, btnBg) >= 4.5 ? light.buttonText : textOn(btnBg);

  const link = ok(dark.link) ? dark.link : readableOnDark(ok(light.link) ? light.link : fallback.link, bg);
  const linkHover = ok(dark.link) ? mixHex(dark.link, "#ffffff", 0.2) : readableOnDark(ok(light.linkHover) ? light.linkHover : fallback.linkHover, bg, 6);

  return {
    // Brand colour: kept, only lightened if it would vanish on the dark page (e.g. dark brown).
    primary: readableOnDark(ok(dark.primary) ? dark.primary : ok(light.primary) ? light.primary : fallback.primary, bg, 3),
    background: bg,
    surface,
    // Raised panels (dropdowns, drawers, inputs, placeholders) and stronger borders - steps up
    // from the page colour, so they always sit visibly above it in the same hue.
    surface2: mixHex(bg, "#ffffff", 0.07),
    surface3: mixHex(bg, "#ffffff", 0.13),
    borderStrong: mixHex(bg, "#ffffff", 0.22),
    card,
    border: ok(dark.border) ? dark.border : DARK_DEFAULTS.border,
    heading: ok(dark.heading) ? dark.heading : DARK_DEFAULTS.heading,
    text: ok(dark.text) ? dark.text : DARK_DEFAULTS.text,
    muted: ok(dark.mutedText) ? dark.mutedText : DARK_DEFAULTS.mutedText,
    headerBg: ok(dark.headerBackground) ? dark.headerBackground : bg,
    footerBg: ok(dark.footerBackground) ? dark.footerBackground : mixHex(bg, "#000000", 0.25),
    topBarBg: ok(dark.topBarBackground) ? dark.topBarBackground : DARK_DEFAULTS.topBarBackground,
    btnBg,
    btnHover,
    btnText,
    link,
    linkHover,
  };
}
