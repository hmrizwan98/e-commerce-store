"use server";

import { adminDb } from "@/lib/firebase/admin";
import { requireAdmin } from "@/lib/firebase/require-admin";
import { requireCurrentTenant } from "@/lib/tenant/current";
import { checkRateLimit } from "@/lib/firebase/rate-limit";
import { tenantCollection } from "@/lib/firebase/tenant-scope";
import { isNextControlFlowError, productSaveError } from "@/lib/products/product-save";
import { slugify } from "@/lib/integrations/hhc/hhc-data";
import { UrlImportError } from "@/lib/url-import/safe-fetch";
import { expandCollectionUrl, fetchProductFromUrl } from "@/lib/url-import/fetch-product";
import type { ImportedProduct } from "@/lib/url-import/extract";
import { buildProductInput, validateUrlPricing, type UrlPricing } from "@/lib/url-import/build-product";
import { claimUrlImport, completeUrlImport, copyImagesToStore, getPreview, releaseUrlClaim, savePreview } from "@/lib/url-import/import-store";
import { createProduct } from "../actions";

/**
 * Import from URL. The store is always the server-resolved tenant (never sent by the browser),
 * every call is rate-limited per store + admin, other websites are only ever fetched through the
 * SSRF-guarded safeFetch, and "Import" builds the product from the preview the SERVER saved -
 * the browser only sends the admin's choices (name, price, pictures to keep, status...).
 */

type Fail = { success: false; error: string };

async function context(bucket: "url-import-preview" | "url-import") {
  const decoded = await requireAdmin();
  const tenant = await requireCurrentTenant();
  const limit = await checkRateLimit(bucket, `${tenant.id}:${decoded.uid}`);
  if (!limit.allowed) throw new UrlImportError("Too many requests - please wait a few minutes and try again.", 429);
  return { uid: decoded.uid, store: adminDb().collection("stores").doc(tenant.id) };
}

function fail(err: unknown, fallback: string): Fail {
  if (isNextControlFlowError(err)) throw err;
  if (err instanceof UrlImportError) return { success: false, error: err.message };
  console.error("[url-import]", fallback, err instanceof Error ? err.message : err);
  return { success: false, error: fallback };
}

export type UrlPreview = ImportedProduct & { key: string; importedProductId?: string };

export async function previewProductUrlAction(input: { url: string }): Promise<{ success: true; preview: UrlPreview } | Fail> {
  try {
    const { store } = await context("url-import-preview");
    const url = String(input?.url ?? "");
    const product = await fetchProductFromUrl(url, { deadline: Date.now() + 25_000 });
    const saved = await savePreview(store, product.sourceUrl, product);
    return { success: true, preview: { ...product, key: saved.key, ...(saved.importedProductId ? { importedProductId: saved.importedProductId } : {}) } };
  } catch (err) {
    return fail(err, "Couldn't read that page.");
  }
}

/**
 * A Shopify collection / WooCommerce category link -> its products (first 50), each already
 * previewed from the category's own data (one request to the shop instead of 50).
 */
export async function expandCollectionUrlAction(input: { url: string }): Promise<{ success: true; items: { url: string; preview?: UrlPreview }[] } | Fail> {
  try {
    const { store } = await context("url-import-preview");
    const list = await expandCollectionUrl(String(input?.url ?? ""));
    if (!list) return { success: false, error: "That isn't a category link we can read. Paste product links instead (one per line)." };
    if (!list.length) return { success: false, error: "No products were found in that category." };
    const items: { url: string; preview?: UrlPreview }[] = new Array(list.length);
    const queue = list.map((it, i) => ({ it, i }));
    await Promise.all(
      Array.from({ length: 8 }, async () => {
        for (let job = queue.shift(); job; job = queue.shift()) {
          const { it, i } = job;
          if (!it.product) {
            items[i] = { url: it.url };
            continue;
          }
          const saved = await savePreview(store, it.product.sourceUrl, it.product);
          items[i] = { url: it.url, preview: { ...it.product, key: saved.key, ...(saved.importedProductId ? { importedProductId: saved.importedProductId } : {}) } };
        }
      })
    );
    return { success: true, items };
  } catch (err) {
    return fail(err, "Couldn't read that category.");
  }
}

async function uniqueSlug(name: string): Promise<string> {
  const products = await tenantCollection("products");
  const base = slugify(name);
  for (const candidate of [base, `${base}-2`, `${base}-${Date.now().toString(36)}`, `${base}-${Math.random().toString(36).slice(2, 8)}`]) {
    const same = await products.where("slug", "==", candidate).limit(5).get();
    if (!same.docs.some((d) => d.data().isDeleted !== true)) return candidate;
  }
  throw new UrlImportError("Couldn't create a unique product link - please try again.", 409);
}

function readPricing(raw: unknown): UrlPricing {
  const p = (raw ?? {}) as Record<string, unknown>;
  if (p.mode === "set") {
    const compare = p.compareAtPrice === undefined || p.compareAtPrice === null || p.compareAtPrice === "" ? undefined : Number(p.compareAtPrice);
    return { mode: "set", price: Number(p.price), ...(compare !== undefined ? { compareAtPrice: compare } : {}) };
  }
  return { mode: "markup", type: p.type === "fixed" ? "fixed" : "percent", value: Number(p.value) };
}

export async function importProductFromUrlAction(input: {
  key: string;
  name?: string;
  pricing: UrlPricing;
  stock: number;
  status: "draft" | "active";
  categoryId?: string;
  includeVariants?: boolean;
  /** Indexes into the preview's pictures, in the order to show them (empty = all). */
  imageIndexes?: number[];
}): Promise<{ success: true; productId: string; warnings: string[] } | Fail> {
  let claim: { store: FirebaseFirestore.DocumentReference; key: string } | null = null;
  const started = Date.now();
  try {
    const { uid, store } = await context("url-import");
    const key = String(input?.key ?? "");
    if (!/^[a-f0-9]{40}$/.test(key)) throw new UrlImportError("Invalid import - load the link again.");
    const preview = await getPreview(store, key);
    if (!preview) throw new UrlImportError("This preview has expired - load the link again.", 410);

    const pricing = readPricing(input?.pricing);
    const pricingError = validateUrlPricing(pricing, preview.price);
    if (pricingError) throw new UrlImportError(pricingError);
    const stock = Number(input?.stock);
    if (!Number.isInteger(stock) || stock < 0 || stock > 1_000_000) throw new UrlImportError("Stock must be a whole number (0 or more).");
    const status = input?.status === "active" ? "active" : "draft";
    const name = typeof input?.name === "string" && input.name.trim() ? input.name.trim().slice(0, 200) : preview.name;

    let categoryId: string | undefined;
    if (input?.categoryId) {
      if (typeof input.categoryId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(input.categoryId)) throw new UrlImportError("Invalid category.");
      const cat = await store.collection("categories").doc(input.categoryId).get();
      if (!cat.exists || cat.data()?.isDeleted === true) throw new UrlImportError("That category no longer exists - choose another.");
      categoryId = input.categoryId;
    }

    // Only pictures the server itself found on the page can be chosen (by index).
    const indexes = Array.isArray(input?.imageIndexes) && input.imageIndexes.length ? input.imageIndexes : preview.images.map((_, i) => i);
    const chosen = Array.from(new Set(indexes.filter((i) => Number.isInteger(i) && i >= 0 && i < preview.images.length)))
      .slice(0, 10)
      .map((i) => preview.images[i]);
    const includeVariants = input?.includeVariants !== false;
    const variantImages = includeVariants ? preview.variants.map((v) => v.image).filter((u): u is string => Boolean(u) && !chosen.includes(u as string)) : [];

    const c = await claimUrlImport(store, key, uid);
    if (!c.ok) throw new UrlImportError(c.reason === "imported" ? "This product is already in your store." : "This product is being imported right now.", 409);
    claim = { store, key };

    const slug = await uniqueSlug(name);
    const toCopy = Array.from(new Set([...chosen, ...variantImages])).slice(0, 16);
    const copied = await copyImagesToStore(toCopy, slug, started + 45_000);
    const images = chosen.map((u) => copied.map.get(u)).filter((u): u is string => Boolean(u));

    const built = buildProductInput(preview, { name, slug, status, categoryId, pricing, stock, includeVariants, images, imageMap: copied.map });
    if (copied.kept) built.warnings.push(`${copied.kept} picture(s) couldn't be copied and still load from ${preview.sourceHost} - replace them if they stop showing.`);
    if (copied.dropped) built.warnings.push(`${copied.dropped} picture(s) weren't real product pictures and were skipped.`);
    const productId = await createProduct(built.input);
    await completeUrlImport(store, key, productId, uid);
    claim = null;
    return { success: true, productId, warnings: built.warnings };
  } catch (err) {
    if (claim) await releaseUrlClaim(claim.store, claim.key).catch(() => undefined);
    if (isNextControlFlowError(err)) throw err;
    if (err instanceof UrlImportError) return { success: false, error: err.message };
    const msg = productSaveError(err);
    if (msg.startsWith("The product could not be saved")) console.error("[url-import] import failed", err instanceof Error ? err.message : err);
    return { success: false, error: msg };
  }
}
