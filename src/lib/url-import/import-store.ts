import "server-only";
import crypto from "node:crypto";
import sharp from "sharp";
import type { DocumentReference } from "firebase-admin/firestore";
import { compressImage } from "@/lib/images/compress";
import { IMAGE_PRESETS } from "@/lib/images/presets";
import { uploadImageFile } from "@/lib/images/upload-service";
import { safeFetch } from "./safe-fetch";
import type { ImportedProduct } from "./extract";

/**
 * stores/{id}/urlImports/{hash(url)} - server-only in firestore.rules. Holds the last preview the
 * SERVER read (so "Import" uses exactly what the admin saw, without trusting the browser's copy),
 * the import claim (a double click can't create the product twice) and, after import, the
 * product id + source link. Product docs stay free of where the product came from.
 */

export const PREVIEW_TTL_MS = 30 * 60 * 1000;
const STALE_CLAIM_MS = 5 * 60 * 1000;

interface UrlImportDoc {
  sourceUrl: string;
  status?: "previewed" | "importing" | "linked";
  preview?: ImportedProduct;
  previewedAt?: number;
  claimedAt?: number;
  claimedBy?: string;
  productId?: string;
  importedAt?: number;
  importedBy?: string;
}

/** Same product page = same key: host lower-cased, no www, no query/hash, no trailing slash. */
export function urlKey(sourceUrl: string): string {
  const u = new URL(sourceUrl);
  const norm = `${u.hostname.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "").toLowerCase()}`;
  return crypto.createHash("sha256").update(norm).digest("hex").slice(0, 40);
}

const col = (store: DocumentReference) => store.collection("urlImports");

async function liveProductId(store: DocumentReference, data: UrlImportDoc | undefined): Promise<string | null> {
  if (data?.status !== "linked" || !data.productId) return null;
  const p = await store.collection("products").doc(data.productId).get();
  return p.exists && p.data()?.isDeleted !== true ? data.productId : null;
}

/** Saves the server's preview; returns the product id if this page was already imported. */
export async function savePreview(store: DocumentReference, requestedUrl: string, product: ImportedProduct): Promise<{ key: string; importedProductId: string | null }> {
  const key = urlKey(requestedUrl);
  const ref = col(store).doc(key);
  const snap = await ref.get();
  const data = snap.data() as UrlImportDoc | undefined;
  await ref.set({ sourceUrl: product.sourceUrl, preview: product, previewedAt: Date.now(), ...(snap.exists ? {} : { status: "previewed" }) }, { merge: true });
  return { key, importedProductId: await liveProductId(store, data) };
}

export async function getPreview(store: DocumentReference, key: string): Promise<ImportedProduct | null> {
  const snap = await col(store).doc(key).get();
  const data = snap.data() as UrlImportDoc | undefined;
  if (!data?.preview || !data.previewedAt || Date.now() - data.previewedAt > PREVIEW_TTL_MS) return null;
  return data.preview;
}

export type ClaimResult = { ok: true } | { ok: false; reason: "imported"; productId: string } | { ok: false; reason: "busy" };

export async function claimUrlImport(store: DocumentReference, key: string, uid: string): Promise<ClaimResult> {
  const ref = col(store).doc(key);
  return store.firestore.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data() as UrlImportDoc | undefined;
    if (data?.status === "linked" && data.productId) {
      const product = await tx.get(store.collection("products").doc(data.productId));
      if (product.exists && product.data()?.isDeleted !== true) return { ok: false, reason: "imported", productId: data.productId } as const;
    } else if (data?.status === "importing" && Date.now() - (data.claimedAt ?? 0) < STALE_CLAIM_MS) {
      return { ok: false, reason: "busy" } as const;
    }
    tx.set(ref, { status: "importing", claimedAt: Date.now(), claimedBy: uid }, { merge: true });
    return { ok: true } as const;
  });
}

export async function completeUrlImport(store: DocumentReference, key: string, productId: string, uid: string): Promise<void> {
  await col(store).doc(key).set({ status: "linked", productId, importedAt: Date.now(), importedBy: uid }, { merge: true });
}

export async function releaseUrlClaim(store: DocumentReference, key: string): Promise<void> {
  const ref = col(store).doc(key);
  await store.firestore.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.data()?.status === "importing") tx.set(ref, { status: "previewed" }, { merge: true });
  });
}

/**
 * Copies pictures into the store's own image storage (same pipeline as an admin upload: checked
 * to be a real image by sharp, resized and re-encoded to WebP - which also drops anything hidden
 * in the file). A picture that can't be copied (network/storage trouble) keeps its original link;
 * a download that isn't a real picture (error page, tiny icon) is dropped.
 */
export async function copyImagesToStore(
  urls: string[],
  subfolder: string,
  deadline: number
): Promise<{ map: Map<string, string>; copied: number; kept: number; dropped: number }> {
  /** source url -> stored url; a source that turned out not to be a picture is left out. */
  const map = new Map<string, string>();
  let copied = 0;
  let kept = 0;
  let dropped = 0;
  const queue = [...urls];
  async function worker() {
    for (let u = queue.shift(); u !== undefined; u = queue.shift()) {
      if (Date.now() > deadline - 3_000) {
        map.set(u, u);
        kept++;
        continue;
      }
      try {
        const res = await safeFetch(u, { accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8", maxBytes: 12 * 1024 * 1024, timeoutMs: 12_000, deadline });
        if (res.status < 200 || res.status >= 300) throw new Error(`status ${res.status}`);
        const meta = await sharp(res.body, { limitInputPixels: 50_000_000 })
          .metadata()
          .catch(() => null);
        if (!meta?.width || !meta.height || meta.width < 50 || meta.height < 50) {
          dropped++; // an HTML error page, an icon or a broken file - not a product picture
          continue;
        }
        const { buffer } = await compressImage(res.body, IMAGE_PRESETS.product);
        const uploaded = await uploadImageFile(buffer, "product", subfolder);
        map.set(u, uploaded.url);
        copied++;
      } catch {
        map.set(u, u);
        kept++;
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return { map, copied, kept, dropped };
}
