import "server-only";
import { unstable_cache } from "next/cache";
import { headers } from "next/headers";
import { IS_SUPER_ADMIN_HOST_HEADER } from "@/lib/tenant/constants";
import { SUPERADMIN_CACHE_TAG } from "./cache-tags";
import { toPlain } from "./cache-values";

/**
 * Super Admin platform-wide reads that cost reads PER STORE (e.g. 4 order counts for every
 * store), kept for `ttlSeconds`. Tagged `superadmin-data`: cleared when any store document is
 * written (write-invalidation.ts) and by Super Admin -> "Clear all stores cache".
 * Only on the Super Admin host for page renders; Server Actions / scripts read live.
 * ADMIN_DATA_CACHE=off disables it.
 */
export function superAdminCached<A extends unknown[], R>(
  name: string,
  fn: (...args: A) => Promise<R>,
  ttlSeconds: number
): (...args: A) => Promise<R> {
  const cached = unstable_cache(async (...args: unknown[]) => toPlain(await fn(...(args as A))), ["sa1", name], {
    tags: [SUPERADMIN_CACHE_TAG],
    revalidate: ttlSeconds,
  });
  return async (...args: A): Promise<R> => {
    if (process.env.ADMIN_DATA_CACHE === "off") return fn(...args);
    let hdrs: ReturnType<typeof headers>;
    try {
      hdrs = headers();
    } catch {
      return fn(...args); // outside a request
    }
    if (hdrs.get(IS_SUPER_ADMIN_HOST_HEADER) !== "1" || hdrs.get("next-action")) return fn(...args);
    return (await cached(...args)) as R;
  };
}
