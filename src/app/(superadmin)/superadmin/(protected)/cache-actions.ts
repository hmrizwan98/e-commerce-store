"use server";

import { requireSuperAdmin } from "@/lib/firebase/require-super-admin";
import { getStoreById } from "@/lib/firebase/repositories/stores";
import { invalidateAllStoreCaches, invalidateStoreCache } from "@/lib/cache/storefront-cache";

/**
 * Super Admin only: clear the storefront data cache (src/lib/cache/storefront-cache.ts).
 * Normally never needed - every save clears its own store automatically - but useful after
 * editing data directly in the Firebase console (which bypasses the app), or if a storefront
 * ever looks out of date. Clearing costs nothing except a few extra Firestore reads on the
 * next page views while the cache refills.
 */

export type ClearCacheResult = { ok: true } | { ok: false; error: string };

export async function clearStoreCacheAction(storeId: string): Promise<ClearCacheResult> {
  await requireSuperAdmin();
  if (typeof storeId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(storeId)) {
    return { ok: false, error: "Invalid store." };
  }
  const store = await getStoreById(storeId);
  if (!store) return { ok: false, error: "Store not found." };
  if (!invalidateStoreCache(store.id)) return { ok: false, error: "Couldn't clear the cache - try again." };
  console.info(`[cache] Super Admin cleared the storefront cache of store ${store.id} (${store.slug})`);
  return { ok: true };
}

export async function clearAllStoreCachesAction(): Promise<ClearCacheResult> {
  await requireSuperAdmin();
  if (!invalidateAllStoreCaches()) return { ok: false, error: "Couldn't clear the cache - try again." };
  console.info("[cache] Super Admin cleared the storefront cache of ALL stores");
  return { ok: true };
}
