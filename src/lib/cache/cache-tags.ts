import "server-only";
import { revalidateTag } from "next/cache";

/**
 * Tags of the storefront data cache (storefront-cache.ts). Kept free of app imports so the
 * Firestore write hook (write-invalidation.ts, installed from firebase/admin.ts) can use it
 * without an import cycle.
 */

/** Every storefront entry carries this tag - Super Admin "clear all stores" revalidates it. */
export const STOREFRONT_CACHE_TAG = "storefront";

export function storeCacheTag(storeId: string): string {
  return `store:${storeId}`;
}

/**
 * Clears one store's storefront cache. Safe anywhere: outside a Next request (scripts) or
 * where Next forbids it (inside a cached read) it does nothing and returns false.
 */
export function invalidateStoreCache(storeId: string | null | undefined): boolean {
  if (!storeId) return false;
  try {
    revalidateTag(storeCacheTag(storeId));
    return true;
  } catch {
    return false;
  }
}

/** Clears every store's storefront cache. */
export function invalidateAllStoreCaches(): boolean {
  try {
    revalidateTag(STOREFRONT_CACHE_TAG);
    return true;
  } catch {
    return false;
  }
}
