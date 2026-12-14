import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import type { Store } from "@/types/store";

/**
 * The context a storefront data-cache callback runs in (see storefront-cache.ts).
 *
 * Next's unstable_cache forbids headers()/cookies() inside the cached function, but every
 * repository finds its store through getCurrentTenant() -> headers(). So the wrapper resolves
 * the tenant first and runs the callback inside this scope: getCurrentTenant() and
 * requestMemo() read from here instead of the request headers.
 *
 * Kept dependency-free so tenant/current.ts and request-cache.ts can import it without a cycle.
 */
export interface CacheScope {
  tenant: Store;
  memo: Map<string, Promise<unknown>>;
  /** Set when a read swallowed an error and returned a fallback - that result must not be cached. */
  degraded: boolean;
}

const storage = new AsyncLocalStorage<CacheScope>();

export function getCacheScope(): CacheScope | undefined {
  return storage.getStore();
}

export function runInCacheScope<T>(tenant: Store, fn: () => Promise<T>): Promise<T> {
  return storage.run({ tenant, memo: new Map(), degraded: false }, fn);
}

/**
 * Call from any read that catches an error and returns a fallback/empty value. Outside a
 * cache callback it does nothing; inside one it stops that fallback from being cached for a
 * week (the visitor still gets the fallback, the next request tries the database again).
 */
export function markCacheDegraded(): void {
  const scope = storage.getStore();
  if (scope) scope.degraded = true;
}
