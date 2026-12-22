/**
 * Small shared helpers for the image-led "editorial" homepage sections
 * (imageBanner, imageTiles, productGrid). Pure functions - safe on server and client.
 */

/**
 * Merchant-entered links are rendered as <a href>. Only same-site paths ("/...", not "//")
 * and http(s) URLs are allowed, so a pasted "javascript:" URL can never become a link.
 */
export function safeHref(href: string | null | undefined): string | undefined {
  const h = (href ?? "").trim();
  if (!h) return undefined;
  if (h.startsWith("/") && !h.startsWith("//")) return h;
  if (/^https?:\/\//i.test(h)) return h;
  if (h.startsWith("#")) return h;
  return undefined;
}

export type EditorialAspect = "portrait" | "square" | "landscape";

export function aspectClass(aspect: EditorialAspect | undefined, fallback: EditorialAspect = "portrait"): string {
  switch (aspect ?? fallback) {
    case "square":
      return "aspect-square";
    case "landscape":
      return "aspect-[4/3]";
    default:
      // 2:3 is the standard fashion model-shot ratio (most product photos are shot at it).
      return "aspect-[2/3]";
  }
}

/** Breaks a block out of the page `.container` so it runs edge to edge (the page <main> clips overflow-x). */
export const FULL_BLEED_CLASS = "relative left-1/2 w-screen -translate-x-1/2";

export function pickLayout<T extends string>(value: string | undefined, allowed: readonly T[]): T {
  return (allowed as readonly string[]).includes(value ?? "") ? (value as T) : allowed[0];
}

export type HeadingAlign = "center" | "left";
