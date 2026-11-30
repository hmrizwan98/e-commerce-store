import "server-only";
import { FieldValue, type DocumentReference } from "firebase-admin/firestore";
import { HhcApiError, type HhcClient } from "./hhc-client";
import { selectionKey, sellingPrice, type HhcProduct, type SupplierLink } from "./hhc-data";

/**
 * Stock / cost sync for imported HHC products (manual "Sync now" and the daily cron).
 * - Stock: HHC is the source of truth for dropshipped items, so product + variant stock is set
 *   to HHC's quantity; a product gone from HHC is set to 0 (never deleted).
 * - Price: never changed automatically. When HHC's cost differs from the cost our price was
 *   calculated from, the link gets `costChange` and the admin decides (repriceHhcProduct).
 * Store/product ids come from the server; products the admin deleted are skipped.
 */

type LinkDoc = SupplierLink & { status?: string };

export interface SyncSummary {
  checked: number;
  stockUpdated: number;
  unavailable: number;
  costChanges: number;
  errors: number;
}

const linksCol = (store: DocumentReference) => store.collection("supplierLinks");

function lowestWholesale(p: HhcProduct, link: LinkDoc): number {
  if (link.hhcType === "variable" && p.variations.length) {
    const wanted = new Set(Object.values(link.variations ?? {}).map((v) => v.id));
    const prices = p.variations.filter((v) => wanted.has(v.id)).map((v) => v.wholesalePrice);
    if (prices.length) return Math.min(...prices);
  }
  return p.wholesalePrice;
}

/** Applies one HHC product to our product/variants/link. Returns what changed. */
export async function applyHhcProduct(
  store: DocumentReference,
  link: LinkDoc,
  hhc: HhcProduct | null,
  now = Date.now()
): Promise<{ stockUpdated: boolean; unavailable: boolean; costChanged: boolean } | null> {
  const productRef = store.collection("products").doc(link.productId);
  const productSnap = await productRef.get();
  if (!productSnap.exists || productSnap.data()?.isDeleted === true) return null;

  const batch = store.firestore.batch();
  const linkRef = linksCol(store).doc(`hhc-${link.hhcProductId}`);
  let stockUpdated = false;

  if (!hhc) {
    // Gone from HHC (removed/disabled): stop selling it, keep the product for the admin.
    batch.update(productRef, { stock: 0, updatedAt: FieldValue.serverTimestamp() });
    const variants = await productRef.collection("variants").get();
    variants.docs.forEach((v) => batch.update(v.ref, { stock: 0 }));
    batch.set(linkRef, { available: false, lastSyncedAt: now }, { merge: true });
    await batch.commit();
    return { stockUpdated: productSnap.data()?.stock !== 0, unavailable: true, costChanged: false };
  }

  const product = productSnap.data() as { stock?: number; hasVariants?: boolean };
  const variationMap = new Map(hhc.variations.map((v) => [v.id, v]));
  let total = 0;
  const nextVariations: SupplierLink["variations"] = { ...(link.variations ?? {}) };

  if (product.hasVariants) {
    const variants = await productRef.collection("variants").get();
    for (const v of variants.docs) {
      const data = v.data() as { attributeSelections?: Record<string, string>; stock?: number; sku?: string };
      const key = selectionKey(data.attributeSelections ?? {});
      const mapped = link.variations?.[key] ?? Object.values(link.variations ?? {}).find((x) => x.sku && x.sku === data.sku);
      const hv = mapped ? variationMap.get(mapped.id) : undefined;
      const qty = hv ? hv.quantity : 0; // option no longer offered by HHC -> 0
      if (hv && nextVariations[key]) nextVariations[key] = { ...nextVariations[key], wholesalePrice: hv.wholesalePrice };
      total += qty;
      if (data.stock !== qty) {
        batch.update(v.ref, { stock: qty });
        stockUpdated = true;
      }
    }
  } else {
    total = hhc.quantity;
  }
  if (product.stock !== total) {
    batch.update(productRef, { stock: total, updatedAt: FieldValue.serverTimestamp() });
    stockUpdated = true;
  }

  const currentCost = lowestWholesale(hhc, link);
  const basis = link.pricedAtWholesale ?? link.wholesalePrice;
  const costChanged = Number.isFinite(currentCost) && currentCost !== basis;
  batch.set(
    linkRef,
    {
      available: true,
      wholesalePrice: hhc.wholesalePrice,
      variations: nextVariations,
      costChange: costChanged ? { from: basis, to: currentCost, detectedAt: link.costChange?.detectedAt ?? now } : null,
      lastSyncedAt: now,
    },
    { merge: true }
  );
  await batch.commit();
  return { stockUpdated, unavailable: false, costChanged };
}

/** Syncs up to `limit` linked products, least recently synced first. */
export async function syncHhcProducts(store: DocumentReference, client: HhcClient, opts: { limit?: number; deadline?: number } = {}): Promise<SyncSummary> {
  const summary: SyncSummary = { checked: 0, stockUpdated: 0, unavailable: 0, costChanges: 0, errors: 0 };
  // Equality-only query (no composite index needed); oldest-synced first, sorted in memory.
  const all = (await linksCol(store).where("status", "==", "linked").get()).docs.map((d) => d.data() as LinkDoc);
  const batchOf = all.sort((a, b) => (a.lastSyncedAt ?? 0) - (b.lastSyncedAt ?? 0)).slice(0, Math.min(opts.limit ?? 50, 200));
  for (const link of batchOf) {
    if (opts.deadline && Date.now() > opts.deadline) break;
    try {
      let hhc: HhcProduct | null;
      try {
        hhc = await client.getProductById(link.hhcProductId);
      } catch (err) {
        if (err instanceof HhcApiError && err.status === 404) hhc = null;
        else throw err;
      }
      const r = await applyHhcProduct(store, link, hhc);
      summary.checked++;
      if (r?.stockUpdated) summary.stockUpdated++;
      if (r?.unavailable) summary.unavailable++;
      if (r?.costChanged) summary.costChanges++;
    } catch (err) {
      summary.errors++;
      if (err instanceof HhcApiError && (err.status === 401 || err.status === 403 || err.status === 429)) break; // key/limit problem - stop this run
    }
  }
  return summary;
}

/**
 * Re-prices one imported product from HHC's current costs with the link's markup (admin action
 * after a cost change). Prices only - stock is left to the sync.
 */
export async function repriceHhcProduct(store: DocumentReference, productId: string, client: HhcClient): Promise<{ price: number }> {
  const links = await linksCol(store).where("productId", "==", productId).where("status", "==", "linked").limit(1).get();
  if (links.empty) throw new HhcApiError("This product isn't linked to HHC.", 404);
  const link = links.docs[0].data() as LinkDoc;
  const hhc = await client.getProductById(link.hhcProductId);
  const productRef = store.collection("products").doc(productId);
  const product = (await productRef.get()).data() as { hasVariants?: boolean } | undefined;
  if (!product) throw new HhcApiError("Product not found.", 404);

  const byId = new Map(hhc.variations.map((v) => [v.id, v]));
  const batch = store.firestore.batch();
  let price = sellingPrice(hhc.wholesalePrice, link.pricing);
  if (product.hasVariants) {
    const prices: number[] = [];
    const variants = await productRef.collection("variants").get();
    for (const v of variants.docs) {
      const data = v.data() as { attributeSelections?: Record<string, string>; sku?: string };
      const mapped = link.variations?.[selectionKey(data.attributeSelections ?? {})] ?? Object.values(link.variations ?? {}).find((x) => x.sku && x.sku === data.sku);
      const hv = mapped ? byId.get(mapped.id) : undefined;
      if (!hv) continue;
      const p = sellingPrice(hv.wholesalePrice, link.pricing);
      prices.push(p);
      batch.update(v.ref, { price: p });
    }
    if (prices.length) price = Math.min(...prices);
  }
  const basis = lowestWholesale(hhc, link);
  batch.update(productRef, { price, updatedAt: FieldValue.serverTimestamp() });
  batch.set(linksCol(store).doc(`hhc-${link.hhcProductId}`), { pricedAtWholesale: basis, wholesalePrice: hhc.wholesalePrice, costChange: null }, { merge: true });
  await batch.commit();
  return { price };
}

/** Imported products whose HHC cost changed (admin "needs attention" list). */
export async function listCostChanges(store: DocumentReference): Promise<{ productId: string; hhcProductId: number; from: number; to: number }[]> {
  const snap = await linksCol(store).where("status", "==", "linked").get();
  return snap.docs
    .map((d) => d.data() as LinkDoc)
    .filter((l) => l.costChange && Number.isFinite(l.costChange.from) && Number.isFinite(l.costChange.to))
    .map((l) => ({ productId: l.productId, hhcProductId: l.hhcProductId, from: l.costChange!.from, to: l.costChange!.to }));
}
