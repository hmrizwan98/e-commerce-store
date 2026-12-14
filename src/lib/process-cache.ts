import "server-only";

/**
 * Tiny in-memory TTL cache shared by all requests served by ONE server instance (a warm
 * Vercel function). Used only for small, rarely-changing, per-store data that every single
 * storefront request (and every link prefetch) would otherwise re-read from Firestore:
 * tenant lookup, theme, general settings, menus. On the free Firestore plan (50k reads/day
 * shared by ALL stores) those ~10 reads per request were the bulk of the quota.
 *
 * Trade-off: an admin change can take up to `ttlMs` to show on the storefront (instances
 * that already cached the old value). Keep ttl short. Failed computations are not cached.
 * Callers must include the tenant id / slug in `key` so stores can never see each other's data.
 */
const entries = new Map<string, { expires: number; value: Promise<unknown> }>();
const MAX_ENTRIES = 2000;

export function processCache<T>(key: string, ttlMs: number, compute: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = entries.get(key);
  if (hit && hit.expires > now) return hit.value as Promise<T>;
  if (entries.size >= MAX_ENTRIES) {
    entries.forEach((e, k) => {
      if (e.expires <= now) entries.delete(k);
    });
    if (entries.size >= MAX_ENTRIES) entries.clear();
  }
  const value = compute();
  entries.set(key, { expires: now + ttlMs, value });
  // Never keep a failure (e.g. quota error) - the next request should try again.
  value.catch(() => {
    if (entries.get(key)?.value === value) entries.delete(key);
  });
  return value;
}

/** Drop cached entries whose key starts with `prefix` (e.g. after an admin save on this instance). */
export function invalidateProcessCache(prefix: string): void {
  Array.from(entries.keys()).forEach((k) => {
    if (k.startsWith(prefix)) entries.delete(k);
  });
}

/** 30 s: long enough to absorb bursts (page + its link prefetches + bots), short enough for admin edits. */
export const STOREFRONT_CACHE_TTL_MS = 30_000;
