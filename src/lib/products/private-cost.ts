import "server-only";
import { FieldValue, type DocumentReference } from "firebase-admin/firestore";

/**
 * A product's cost price is private business data, but product docs are publicly readable
 * (storefront reads them from the browser). So costPrice lives in the server-only
 * stores/{id}/productPrivate/{productId} doc instead. Older products may still carry
 * `costPrice` on the product doc ("legacy"): read as a fallback, removed on the next save or
 * by scripts/migrate-product-costs.ts.
 */

const privateRef = (store: DocumentReference, productId: string) => store.collection("productPrivate").doc(productId);

function validCost(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined;
}

export async function getProductCost(store: DocumentReference, productId: string, legacyCost?: unknown): Promise<number | undefined> {
  const snap = await privateRef(store, productId).get();
  return validCost(snap.data()?.costPrice) ?? validCost(legacyCost);
}

/** Saves (or clears, when undefined) the cost and removes any legacy copy from the product doc. */
export async function setProductCost(store: DocumentReference, productId: string, cost: number | undefined): Promise<void> {
  const batch = store.firestore.batch();
  const value = validCost(cost);
  batch.set(privateRef(store, productId), { costPrice: value ?? FieldValue.delete(), updatedAt: Date.now() }, { merge: true });
  batch.set(store.collection("products").doc(productId), { costPrice: FieldValue.delete() }, { merge: true });
  await batch.commit();
}

/** Migration helper: moves a legacy cost off one product doc. Writes only when `apply`. */
export async function migrateLegacyProductCost(
  store: DocumentReference,
  productId: string,
  legacyCost: unknown,
  apply: boolean
): Promise<"none" | "found" | "moved"> {
  if (legacyCost === undefined) return "none";
  if (!apply) return "found";
  const existing = (await privateRef(store, productId).get()).data()?.costPrice;
  // Never overwrite a cost already saved privately (newer than the legacy copy).
  await setProductCost(store, productId, validCost(existing) ?? validCost(legacyCost));
  return "moved";
}
