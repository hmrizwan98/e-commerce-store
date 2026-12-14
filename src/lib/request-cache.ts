import "server-only";
import { headers } from "next/headers";
import { getCacheScope } from "@/lib/cache/cache-scope";

const store = new WeakMap<Headers, Map<string, Promise<unknown>>>();

/**
 * Per-request memoization keyed off the stable Headers object next/headers() returns for
 * this request. Deliberately NOT React's cache() - that combined with next/headers()
 * across a Server Action's post-action RSC re-render previously corrupted React's own hook
 * dispatcher state (see src/lib/tenant/current.ts's comment). A plain WeakMap keyed on the
 * Headers object identity dedupes repeat calls within one request without touching that
 * primitive at all.
 */
export function requestMemo<T>(key: string, compute: () => Promise<T>): Promise<T> {
  // Inside a storefront data-cache callback headers() is off-limits - memoize per callback instead.
  const scope = getCacheScope();
  if (scope) {
    if (!scope.memo.has(key)) scope.memo.set(key, compute());
    return scope.memo.get(key) as Promise<T>;
  }
  const hdrs = headers();
  let bucket = store.get(hdrs);
  if (!bucket) {
    bucket = new Map();
    store.set(hdrs, bucket);
  }
  if (!bucket.has(key)) {
    bucket.set(key, compute());
  }
  return bucket.get(key) as Promise<T>;
}
