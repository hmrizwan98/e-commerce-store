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

/** Dark colour fields the admin can set (Customizer -> Colors), in the order they're shown. */
export type DarkColorKey = keyof DarkColorInput;

/**
 * Every colour variable the storefront reads, for dark mode. Admin-picked dark colours win as
 * long as they stay readable; anything not picked - or picked but unreadable (e.g. near-black
 * body text, a white footer, bright white borders) - is replaced by a readable one, and its key
 * is listed in `adjusted` so the Customizer can say so. Derived defaults: a dark (black/navy)
 * button turns light, links/brand colours are lightened until they pass contrast.
 */
export function darkPalette(light: LightColors, dark: DarkColorInput, fallback: { primary: string; link: string; linkHover: string; button: string; buttonHover: string; buttonText: string }) {
  const adjusted: DarkColorKey[] = [];
  /** The admin's colour if it passes `good`, else the automatic one (and remember why). */
  const pick = (key: DarkColorKey, auto: string, good: (c: string) => boolean): string => {
    const v = dark[key];
    if (!ok(v)) return auto;
    if (good(v)) return v;
    adjusted.push(key);
    return auto;
  };
  const HEAD = DARK_DEFAULTS.heading;
  const isDarkSurface = (c: string) => contrastRatio(HEAD, c) >= 7; // light text reads well on it

  const bg = pick("background", DARK_DEFAULTS.background, isDarkSurface);
  const card = pick("card", DARK_DEFAULTS.card, isDarkSurface);
  const surface = pick("surface", mixHex(bg, "#ffffff", 0.05), isDarkSurface);
  const headerBg = pick("headerBackground", bg, isDarkSurface);
  const footerBg = pick("footerBackground", mixHex(bg, "#000000", 0.25), isDarkSurface);
  const topBarBg = pick("topBarBackground", DARK_DEFAULTS.topBarBackground, isDarkSurface);
  const heading = pick("heading", HEAD, (c) => contrastRatio(c, bg) >= 7);
  const text = pick("text", DARK_DEFAULTS.text, (c) => contrastRatio(c, bg) >= 4.5);
  const muted = pick("mutedText", DARK_DEFAULTS.mutedText, (c) => contrastRatio(c, bg) >= 3);
  // A border should separate, not shout: visible but well below text contrast.
  const border = pick("border", DARK_DEFAULTS.border, (c) => {
    const cr = contrastRatio(c, bg);
    return cr >= 1.15 && cr <= 3;
  });

  const lightBtn = ok(light.buttonBackground) ? light.buttonBackground : ok(light.primary) ? light.primary : fallback.button;
  const lightBtnHover = ok(light.buttonHoverBackground) ? light.buttonHoverBackground : lightBtn;
  // A button that disappears on the dark page (black / navy) is flipped to a light one.
  const invisible = contrastRatio(lightBtn, bg) < 3;
  const autoBtn = invisible ? "#f5f5f5" : lightBtn;
  const btnBg = pick("buttonBackground", autoBtn, (c) => contrastRatio(c, bg) >= 1.6);
  const hoverOf = (c: string) => mixHex(c, textOn(c) === "#ffffff" ? "#ffffff" : "#000000", 0.12);
  const btnHover =
    btnBg !== lightBtn ? hoverOf(btnBg) : contrastRatio(lightBtnHover, bg) >= 3 ? lightBtnHover : hoverOf(btnBg);
  const autoBtnText = ok(light.buttonText) && contrastRatio(light.buttonText, btnBg) >= 4.5 ? light.buttonText : textOn(btnBg);
  const btnText = pick("buttonText", autoBtnText, (c) => contrastRatio(c, btnBg) >= 4.5);

  const autoLink = readableOnDark(ok(light.link) ? light.link : fallback.link, bg);
  const link = pick("link", autoLink, (c) => contrastRatio(c, bg) >= 4.5);
  const linkHover = link === autoLink ? readableOnDark(ok(light.linkHover) ? light.linkHover : fallback.linkHover, bg, 6) : mixHex(link, "#ffffff", 0.2);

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
    border,
    heading,
    text,
    muted,
    headerBg,
    footerBg,
    topBarBg,
    btnBg,
    btnHover,
    btnText,
    link,
    linkHover,
    /** Admin-picked dark colours that were unreadable and replaced (shown as a warning). */
    adjusted,
  };
}
