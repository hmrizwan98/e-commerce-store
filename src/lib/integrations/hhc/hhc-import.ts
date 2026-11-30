import "server-only";
import type { DocumentReference } from "firebase-admin/firestore";
import type { SupplierLink } from "./hhc-data";

/**
 * Supplier links: stores/{id}/supplierLinks/hhc-{hhcProductId} (server-only in firestore.rules).
 * Kept OUT of the product doc on purpose - product docs are publicly readable, and the HHC
 * wholesale price / variation ids are the store's private business data. The deterministic doc
 * id makes a double-click (or two admins) unable to import the same HHC product twice.
 */

export const linkId = (hhcProductId: number) => `hhc-${hhcProductId}`;
const linksCol = (store: DocumentReference) => store.collection("supplierLinks");

/** A claim that never finished (crash mid-import) stops blocking after this long. */
const STALE_CLAIM_MS = 5 * 60 * 1000;

export type ClaimResult = { ok: true } | { ok: false; reason: "imported"; productId: string } | { ok: false; reason: "busy" };

/**
 * Reserves the HHC product for import in a transaction. An existing link whose product was
 * deleted (trash or gone) is re-claimable, so the merchant can import it again.
 */
export async function claimHhcImport(store: DocumentReference, hhcProductId: number, actorUid: string): Promise<ClaimResult> {
  const linkRef = linksCol(store).doc(linkId(hhcProductId));
  return store.firestore.runTransaction(async (tx) => {
    const snap = await tx.get(linkRef);
    const data = snap.data() as (Partial<SupplierLink> & { status?: string; claimedAt?: number }) | undefined;
    if (snap.exists && data) {
      if (data.status === "linked" && data.productId) {
        const product = await tx.get(store.collection("products").doc(data.productId));
        if (product.exists && product.data()?.isDeleted !== true) return { ok: false, reason: "imported", productId: data.productId } as const;
      } else if (data.status === "importing" && Date.now() - (data.claimedAt ?? 0) < STALE_CLAIM_MS) {
        return { ok: false, reason: "busy" } as const;
      }
    }
    tx.set(linkRef, { status: "importing", provider: "hhc", hhcProductId, claimedAt: Date.now(), claimedBy: actorUid });
    return { ok: true } as const;
  });
}

export async function completeHhcImport(store: DocumentReference, link: SupplierLink): Promise<void> {
  await linksCol(store).doc(linkId(link.hhcProductId)).set({ ...link, status: "linked" });
}

export async function releaseHhcClaim(store: DocumentReference, hhcProductId: number): Promise<void> {
  const linkRef = linksCol(store).doc(linkId(hhcProductId));
  await store.firestore.runTransaction(async (tx) => {
    const snap = await tx.get(linkRef);
    if (snap.exists && snap.data()?.status === "importing") tx.delete(linkRef);
  });
}

/** HHC ids already imported into this store (for "Imported" badges), mapped to our product ids. */
export async function getImportedHhcIds(store: DocumentReference, hhcProductIds: number[]): Promise<Record<number, string>> {
  const ids = Array.from(new Set(hhcProductIds.filter((n) => Number.isInteger(n) && n > 0))).slice(0, 100);
  if (!ids.length) return {};
  const snaps = await store.firestore.getAll(...ids.map((id) => linksCol(store).doc(linkId(id))));
  const out: Record<number, string> = {};
  for (const s of snaps) {
    const d = s.data() as { status?: string; productId?: string; hhcProductId?: number } | undefined;
    if (d?.status === "linked" && d.productId && d.hhcProductId) out[d.hhcProductId] = d.productId;
  }
  return out;
}
