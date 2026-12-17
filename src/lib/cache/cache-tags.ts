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
    // Content changed: the store's admin cache must not keep showing it either.
    revalidateTag(adminCacheTag(storeId));
    return true;
  } catch {
    return false;
  }
}

/** Clears every store's storefront cache. */
export function invalidateAllStoreCaches(): boolean {
  try {
    revalidateTag(STOREFRONT_CACHE_TAG);
    revalidateTag(ADMIN_CACHE_TAG);
    revalidateTag(SUPERADMIN_CACHE_TAG);
    return true;
  } catch {
    return false;
  }
}

/**
 * Store Admin data cache (admin-cache.ts): a separate tag per store, cleared on ANY write to
 * that store's catalogue, content, settings, orders or customers - so admins never see old
 * numbers, but re-opening a page with nothing changed costs no Firestore reads.
 */
/** Super Admin platform-wide reads (superadmin-cache.ts). */
export const SUPERADMIN_CACHE_TAG = "superadmin-data";

export function invalidateSuperAdminCache(): boolean {
  try {
    revalidateTag(SUPERADMIN_CACHE_TAG);
    return true;
  } catch {
    return false;
  }
}

/** Every admin entry carries this tag too - cleared with "clear all stores". */
export const ADMIN_CACHE_TAG = "admin-data";

export function adminCacheTag(storeId: string): string {
  return `admin:${storeId}`;
}

export function invalidateAdminCache(storeId: string | null | undefined): boolean {
  if (!storeId) return false;
  try {
    revalidateTag(adminCacheTag(storeId));
    return true;
  } catch {
    return false;
  }
}
