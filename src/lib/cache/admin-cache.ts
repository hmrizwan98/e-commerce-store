import "server-only";
import { unstable_cache } from "next/cache";
import { headers } from "next/headers";
import { getCurrentTenant } from "@/lib/tenant/current";
import { requestMemo } from "@/lib/request-cache";
import { IS_ADMIN_HOST_HEADER, IS_SUPER_ADMIN_HOST_HEADER } from "@/lib/tenant/constants";
import { getCacheScope, runInCacheScope } from "./cache-scope";
import { ADMIN_CACHE_TAG, adminCacheTag } from "./cache-tags";
import { DegradedResult, toPlain } from "./cache-values";
import type { Store } from "@/types/store";

/**
 * Store Admin data cache - the admin twin of storefront-cache.ts.
 *
 * WHY: every admin page view used to re-read the same data (all tracked products for
 * Inventory, every product id for Reviews, recent orders for the Dashboard and Customers...),
 * and the Firestore free plan is 50k reads/day for ALL stores together.
 *
 * FRESHNESS: the entry is tagged `admin:{storeId}` and the Firestore write hook
 * (write-invalidation.ts) clears that tag right after ANY committed write to the store's
 * products, catalogue, content, settings, theme (incl. draft), orders or customers - from any
 * code path. So admins never see old data; re-opening a page with nothing changed is free.
 * ADMIN_CACHE_TTL_SECONDS is only a backstop (e.g. "last 14 days" windows roll over).
 *
 * ONLY on Store Admin hosts, for page renders and API routes. Never on Super Admin, Server
 * Actions (`next-action`), storefront, or outside a request. ADMIN_DATA_CACHE=off disables it.
 */
export const ADMIN_CACHE_TTL_SECONDS = 10 * 60;
const CACHE_VERSION = "ad1";

function adminCacheDisabled(): boolean {
  return process.env.ADMIN_DATA_CACHE === "off";
}

/** True for a Store Admin page/API request that may use the admin cache (no store lookup yet). */
export function isAdminCacheRequest(): boolean {
  if (adminCacheDisabled() || getCacheScope()) return false;
  let hdrs: ReturnType<typeof headers>;
  try {
    hdrs = headers();
  } catch {
    return false; // outside a request (scripts, tests)
  }
  if (hdrs.get(IS_ADMIN_HOST_HEADER) !== "1") return false;
  if (hdrs.get(IS_SUPER_ADMIN_HOST_HEADER) === "1") return false;
  if (hdrs.get("next-action")) return false; // Server Action - always live
  return true;
}

async function adminCacheTenant(): Promise<Store | null> {
  if (!isAdminCacheRequest()) return null;
  return (await getCurrentTenant()) ?? null;
}

/**
 * Runs `fn` through the admin cache for `tenant` (key = version + name + store id + args).
 * Exported for storefront-cache.ts, which routes its reads here on admin hosts.
 */
export function readThroughAdminCache<R>(tenant: Store, name: string, args: unknown[], fn: () => Promise<R>): Promise<R> {
  const cached = unstable_cache(
    async (storeId: string, ...keyArgs: unknown[]) => {
      void storeId;
      void keyArgs; // both only feed the cache key
      return runInCacheScope(tenant, async () => {
        const result = toPlain(await fn());
        // A fallback after an error is served but never stored.
        if (getCacheScope()?.degraded) throw new DegradedResult(result);
        return result;
      });
    },
    [CACHE_VERSION, name],
    { tags: [adminCacheTag(tenant.id), ADMIN_CACHE_TAG], revalidate: ADMIN_CACHE_TTL_SECONDS }
  );
  return requestMemo(`adc:${name}:${JSON.stringify(args)}`, async () => {
    try {
      return (await cached(tenant.id, ...args)) as R;
    } catch (err) {
      if (err instanceof DegradedResult) return err.value as R;
      throw err;
    }
  });
}

/**
 * Wraps a read that Store Admin pages repeat. Arguments must be JSON-serializable (they are
 * part of the key) and the read must only touch the CURRENT store's data.
 */
export function adminCached<A extends unknown[], R>(
  name: string,
  fn: (...args: A) => Promise<R>
): (...args: A) => Promise<R> {
  return async (...args: A): Promise<R> => {
    const tenant = await adminCacheTenant();
    if (!tenant) return fn(...args);
    return readThroughAdminCache(tenant, name, args, () => fn(...args));
  };
}
