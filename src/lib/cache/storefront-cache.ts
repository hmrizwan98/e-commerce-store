import "server-only";
import { unstable_cache, revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getCurrentTenant, peekCurrentTenantId } from "@/lib/tenant/current";
import { requestMemo } from "@/lib/request-cache";
import {
  IS_ADMIN_HOST_HEADER,
  IS_SUPER_ADMIN_HOST_HEADER,
  REQUEST_PATH_HEADER,
} from "@/lib/tenant/constants";
import { getCacheScope, runInCacheScope } from "./cache-scope";
import { STOREFRONT_CACHE_TAG, storeCacheTag, invalidateStoreCache } from "./cache-tags";
import type { Store } from "@/types/store";

/**
 * Storefront data cache (Next.js Data Cache via unstable_cache - on Vercel it is shared by
 * every server instance and survives deploys of the same build).
 *
 * WHAT: storefront catalogue/content reads (products, categories, settings, theme, menus...)
 * are kept for up to STOREFRONT_CACHE_TTL_SECONDS per store, so visitors mostly cost 0
 * Firestore reads.
 *
 * FRESHNESS: every write to that store's content (admin save, order stock change, supplier
 * sync, bulk import, Super Admin edit) clears the store's tag right after Firestore commits
 * (cache-invalidation.ts), so the next page view reads fresh data. The TTL is only a backstop.
 *
 * NEVER CACHED (the wrapper just calls the real function):
 *  - Store Admin / Super Admin hosts, Server Actions, API routes
 *  - cart, checkout, order tracking, account, login/signup pages
 *  - requests without a resolved, active store
 *  - time-based reads (announcement bars, blog posts, scheduled banners) - not wrapped at all
 *  - a read that fell back after an error (markCacheDegraded) - served, not stored
 *
 * Set STOREFRONT_DATA_CACHE=off to disable it entirely (every read goes to Firestore).
 */

export const STOREFRONT_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60; // 1 week
/** Bump to orphan every existing entry if a cached value's shape changes in a deploy. */
const CACHE_VERSION = "sf1";

export { STOREFRONT_CACHE_TAG, storeCacheTag, invalidateStoreCache, invalidateAllStoreCaches } from "./cache-tags";

/** Path segments whose pages always read live data (checked against the visitor's real path). */
const UNCACHED_PATH =
  /(^|\/)(api|cart|checkout|order-tracking|account|account-[a-z-]+|login|signup|forgot-pass|subscription|admin|superadmin)(\/|$)/i;

export function isUncachedStorefrontPath(path: string): boolean {
  return UNCACHED_PATH.test(path.split("?")[0] ?? "");
}

function cacheDisabled(): boolean {
  return process.env.STOREFRONT_DATA_CACHE === "off";
}

/** The store to cache for, or null when this call must go straight to Firestore. */
async function cacheableTenant(): Promise<Store | null> {
  if (cacheDisabled()) return null;
  if (getCacheScope()) return null; // already inside a cached read - the outer entry covers it

  let hdrs: ReturnType<typeof headers>;
  try {
    hdrs = headers();
  } catch {
    return null; // outside a request (scripts, tests)
  }
  if (hdrs.get(IS_ADMIN_HOST_HEADER) === "1" || hdrs.get(IS_SUPER_ADMIN_HOST_HEADER) === "1") return null;
  if (hdrs.get("next-action")) return null; // Server Action - always live

  // Set by middleware.ts for every request; missing means we can't tell the page -> don't cache.
  const path = hdrs.get(REQUEST_PATH_HEADER);
  if (!path || isUncachedStorefrontPath(path)) return null;

  const tenant = await getCurrentTenant();
  if (!tenant || tenant.status !== "active") return null;
  return tenant;
}

class DegradedResult {
  constructor(readonly value: unknown) {}
}

/**
 * Firestore Timestamps -> millis (as docData() already does for createdAt/updatedAt), then a
 * JSON round trip - a cache hit is always JSON, so a miss returns exactly the same shape.
 */
function toPlain<T>(value: T): T {
  if (value === undefined) return value;
  const json = JSON.stringify(value, function (this: Record<string, unknown>, key, val) {
    const original = key === "" ? value : this[key];
    if (original && typeof original === "object" && typeof (original as { toMillis?: unknown }).toMillis === "function") {
      return (original as { toMillis: () => number }).toMillis();
    }
    return val;
  });
  return JSON.parse(json) as T;
}

/**
 * Wraps a storefront read so it is served from the per-store data cache when allowed (see the
 * rules above). Arguments must be JSON-serializable - they become part of the cache key,
 * together with the store id and `name` (which must be unique per function).
 */
export function storefrontCached<A extends unknown[], R>(
  name: string,
  fn: (...args: A) => Promise<R>
): (...args: A) => Promise<R> {
  return async (...args: A): Promise<R> => {
    const tenant = await cacheableTenant();
    if (!tenant) return fn(...args);

    const cached = unstable_cache(
      async (storeId: string, ...keyArgs: unknown[]) => {
        void storeId;
        void keyArgs; // both only feed the cache key
        return runInCacheScope(tenant, async () => {
          const result = toPlain(await fn(...args));
          const scope = getCacheScope();
          // Throwing keeps unstable_cache from storing it; caught right below.
          if (scope?.degraded) throw new DegradedResult(result);
          return result;
        });
      },
      [CACHE_VERSION, name],
      { tags: [storeCacheTag(tenant.id), STOREFRONT_CACHE_TAG], revalidate: STOREFRONT_CACHE_TTL_SECONDS }
    );

    // One lookup per request for the same read (layout + page + metadata often ask twice).
    return requestMemo(`sfc:${name}:${JSON.stringify(args)}`, async () => {
      try {
        return (await cached(tenant.id, ...args)) as R;
      } catch (err) {
        if (err instanceof DegradedResult) return err.value as R;
        throw err;
      }
    });
  };
}

/**
 * For Store Admin actions after a save: clears THIS store's storefront cache (the store
 * getCurrentTenant() resolved for the request - every admin action does that via requireAdmin).
 * Replaces the old revalidatePath("/", "layout"), which cleared every store on the platform.
 * The Firestore write hook (write-invalidation.ts) already does this for content writes; this
 * keeps it explicit and also refreshes the admin's own router cache. Sync, never throws.
 */
export function revalidateCurrentStorefront(): void {
  try {
    const storeId = peekCurrentTenantId();
    if (storeId) invalidateStoreCache(storeId);
    else revalidatePath("/", "layout"); // store unknown - fall back to the old platform-wide clear
  } catch (err) {
    console.error("[revalidateCurrentStorefront] ignored:", err);
  }
}
