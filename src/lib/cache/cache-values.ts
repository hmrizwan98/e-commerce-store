/** Shared by storefront-cache.ts and admin-cache.ts. */

/** Thrown out of an unstable_cache callback so a fallback result is served but never stored. */
export class DegradedResult {
  constructor(readonly value: unknown) {}
}

/**
 * Firestore Timestamps -> millis (as docData() already does for createdAt/updatedAt), then a
 * JSON round trip - a cache hit is always JSON, so a miss returns exactly the same shape.
 */
export function toPlain<T>(value: T): T {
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
