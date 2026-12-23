/**
 * Global next/image loader (next.config.js -> images.loader "custom").
 *
 * Images are NOT resized by Vercel Image Optimization (Hobby plan: 5,000 transformations a
 * month, and every image x width x format counted). Instead:
 *  - our Cloudinary images: Cloudinary resizes them - one of 3 widths, WebP only, so each
 *    image costs at most 3 Cloudinary transformations, ever (derived images are cached);
 *  - Pexels / Unsplash demo photos: their own free resizing (?w=);
 *  - anything else (local files, logos, SVGs, pasted links from other sites): served as-is.
 * Uploads are already compressed in the browser and on the server (ImageUploader, compress.ts).
 */
import { CLOUDINARY_CLOUD_NAME } from "@/lib/cloudinary/client";

/** The only widths ever requested from Cloudinary / Pexels. */
export const IMAGE_WIDTH_BUCKETS = [400, 800, 1600] as const;

export function bucketWidth(width: number): number {
  for (const w of IMAGE_WIDTH_BUCKETS) if (width <= w) return w;
  return IMAGE_WIDTH_BUCKETS[IMAGE_WIDTH_BUCKETS.length - 1];
}

const UPLOAD_MARKER = "/image/upload/";
/** One Cloudinary transformation part (f_auto, q_auto, dpr_auto, e_trim, w_800, c_limit ...).
 * Known parameter names only, so a folder such as "my_store" is never mistaken for one. */
const TRANSFORM_PART = /^(a|ar|b|bo|c|co|dpr|e|f|fl|g|h|o|q|r|t|w|x|y|z)_[^,/]+$/;
const isTransformSegment = (seg: string) => seg.split(",").every((p) => TRANSFORM_PART.test(p));

export function cloudinaryUrl(src: string, width: number): string {
  const idx = src.indexOf(UPLOAD_MARKER);
  if (idx === -1) return src;
  const head = src.slice(0, idx + UPLOAD_MARKER.length);
  const parts = src.slice(idx + UPLOAD_MARKER.length).split("/");
  // Drop transformations already in the URL (safeImageSrc adds f_auto,q_auto,dpr_auto,e_trim),
  // keeping only whether the border trim was asked for.
  let trim = false;
  while (parts.length > 1 && isTransformSegment(parts[0])) {
    if (parts[0].split(",").includes("e_trim")) trim = true;
    parts.shift();
  }
  const t = ["f_webp", "q_auto", ...(trim ? ["e_trim"] : []), "c_limit", `w_${bucketWidth(width)}`];
  return `${head}${t.join(",")}/${parts.join("/")}`;
}

export function pexelsUrl(src: string, width: number): string {
  try {
    const u = new URL(src);
    u.searchParams.set("auto", "compress");
    u.searchParams.set("cs", "tinysrgb");
    u.searchParams.set("w", String(bucketWidth(width)));
    u.searchParams.delete("h");
    return u.toString();
  } catch {
    return src;
  }
}

/** Unsplash (standard theme demo photos) resizes for free too. */
export function unsplashUrl(src: string, width: number): string {
  try {
    const u = new URL(src);
    u.searchParams.set("auto", "format");
    u.searchParams.set("w", String(bucketWidth(width)));
    if (!u.searchParams.has("q")) u.searchParams.set("q", "75");
    return u.toString();
  } catch {
    return src;
  }
}

export default function imageLoader({ src, width }: { src: string; width: number; quality?: number }): string {
  if (!src || src.startsWith("/") || src.startsWith("data:") || src.startsWith("blob:")) return src;
  if (/\.svg(\?|$)/i.test(src)) return src;
  if (CLOUDINARY_CLOUD_NAME && src.includes(`res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/image/upload/`)) {
    return cloudinaryUrl(src, width);
  }
  if (src.startsWith("https://images.pexels.com/")) return pexelsUrl(src, width);
  if (src.startsWith("https://images.unsplash.com/")) return unsplashUrl(src, width);
  return src;
}
