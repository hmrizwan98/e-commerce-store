import "server-only";
import { cookies, headers } from "next/headers";
import { adminDb } from "@/lib/firebase/admin";
import { docData } from "@/lib/firebase/repositories/utils";
import { requestMemo } from "@/lib/request-cache";
import { getCacheScope } from "@/lib/cache/cache-scope";
import { processCache, STOREFRONT_CACHE_TTL_MS } from "@/lib/process-cache";
import {
  TENANT_SLUG_HEADER,
  TENANT_CUSTOM_DOMAIN_HEADER,
  FRONTSTORE_COOKIE,
  IS_ADMIN_HOST_HEADER,
  IS_SUPER_ADMIN_HOST_HEADER,
} from "./constants";
import { normalizeHostname } from "./hostname";
import type { Store } from "@/types/store";

/**
 * Resolves the current request's tenant in exact priority order:
 *
 * 1. Priority 1 — Exact Custom Hostname / Domain Mapping (e.g. glamix.pk or admin.glamix.pk)
 * 2. Priority 2 — Platform Tenant Subdomain (x-tenant-slug header set by middleware)
 * 3. Priority 3 — Reserved Platform Hostname Handling (webriiz.com, www.webriiz.com, superadmin.webriiz.com)
 * 4. Dev Fallbacks — DEV_TENANT_SLUG or first available store in non-production.
 *
 * Returns null when no tenant applies to this request (e.g. marketing or superadmin domain).
 * An "archived" store never resolves.
 * requireCurrentTenant() enforces status === "active" and rejects suspended stores.
 */
export async function getCurrentTenant(): Promise<Store | null> {
  // Inside a storefront data-cache callback (storefront-cache.ts) the store was already resolved.
  const scope = getCacheScope();
  if (scope) return scope.tenant;
  const hdrs = headers();
  return requestMemo("current-tenant", () =>
    resolveCurrentTenant().then((tenant) => {
      resolvedTenantIds.set(hdrs, tenant?.id ?? null);
      return tenant;
    })
  );
}

const resolvedTenantIds = new WeakMap<object, string | null>();

/**
 * The store id getCurrentTenant() already resolved for this request, read synchronously
 * (null if it hasn't run yet or there is no request). Lets sync helpers such as
 * revalidateCurrentStorefront() target just this store without another await.
 */
export function peekCurrentTenantId(): string | null {
  const scope = getCacheScope();
  if (scope) return scope.tenant.id;
  try {
    return resolvedTenantIds.get(headers()) ?? null;
  } catch {
    return null;
  }
}

async function resolveCurrentTenant(): Promise<Store | null> {
  const hdrs = headers();

  const customDomainHeader = hdrs.get(TENANT_CUSTOM_DOMAIN_HEADER)?.trim() || null;
  const headerSlug = hdrs.get(TENANT_SLUG_HEADER)?.trim() || null;
  const cookieSlug = cookies().get(FRONTSTORE_COOKIE)?.value?.trim() || null;
  const rawHost = normalizeHostname(hdrs.get("x-forwarded-host") || hdrs.get("host") || "");
  const rootDomain = normalizeHostname(process.env.NEXT_PUBLIC_ROOT_DOMAIN || (process.env.NODE_ENV === "production" ? "webriiz.com" : undefined));

  // 1. Priority 1: Exact Custom Hostname / Domain Mapping (e.g. glamix.pk or admin.glamix.pk)
  let domainToQuery = customDomainHeader;
  if (!domainToQuery && rawHost && rawHost !== "localhost" && rawHost !== "127.0.0.1") {
    if (!rootDomain || (!rawHost.endsWith(`.${rootDomain}`) && rawHost !== rootDomain && rawHost !== `www.${rootDomain}`)) {
      domainToQuery = rawHost.startsWith("admin.") ? rawHost.slice(6) : rawHost;
    }
  }

  // Storefront requests (and their link prefetches) share the store lookup for a few seconds
  // (process-cache.ts) - it ran on every request. Store Admin / Super Admin hosts always read
  // fresh, so a status or settings change is visible to them immediately.
  const isAdminHost = hdrs.get(IS_ADMIN_HOST_HEADER) === "1" || hdrs.get(IS_SUPER_ADMIN_HOST_HEADER) === "1";
  const lookup = (key: string, compute: () => Promise<Store | null>) =>
    isAdminHost ? compute() : processCache(`tenant:${key}`, STOREFRONT_CACHE_TTL_MS, compute);

  if (domainToQuery) {
    // www.<domain> normally redirects to <domain> at the hosting layer; if a request still
    // arrives on www (e.g. that redirect isn't set up), resolve it to the same store.
    const candidates = domainToQuery.startsWith("www.") ? [domainToQuery, domainToQuery.slice(4)] : [domainToQuery];
    const store = await lookup(`domain:${candidates.join(",")}`, async () => {
      const byDomain = await adminDb().collection("stores").where("domains", "array-contains-any", candidates).limit(1).get();
      return byDomain.empty ? null : docData<Store>(byDomain.docs[0]);
    });
    if (store && store.status !== "archived") return store;
  }

  // 2. Priority 2: Platform Tenant Subdomain (x-tenant-slug or preview cookie)
  const slugToResolve = headerSlug || cookieSlug;
  if (slugToResolve) {
    const store = await lookup(`slug:${slugToResolve}`, async () => {
      const snap = await adminDb().collection("stores").where("slug", "==", slugToResolve).limit(1).get();
      return snap.empty ? null : docData<Store>(snap.docs[0]);
    });
    if (store && store.status !== "archived") return store;
    return null;
  }

  // 3. Priority 3: Reserved Platform Hostname Handling (webriiz.com, www.webriiz.com, superadmin.webriiz.com)
  const isReservedHost =
    (rootDomain && (rawHost === rootDomain || rawHost === `www.${rootDomain}` || rawHost === `superadmin.${rootDomain}`)) ||
    rawHost === "superadmin.localhost";

  if (isReservedHost) {
    return null;
  }

  // 4. Development environment explicit DEV_TENANT_SLUG override
  const devSlug = process.env.NODE_ENV !== "production" ? process.env.DEV_TENANT_SLUG?.trim() || null : null;
  if (devSlug) {
    const snap = await adminDb().collection("stores").where("slug", "==", devSlug).limit(1).get();
    if (!snap.empty) {
      const store = docData<Store>(snap.docs[0]);
      if (store && store.status !== "archived") return store;
    }
  }

  // 5. Local-dev fallback: first available store (only when no slug or host matched in non-prod)
  if (process.env.NODE_ENV !== "production") {
    const fallbackSnap = await adminDb().collection("stores").orderBy("createdAt", "asc").limit(1).get();
    if (!fallbackSnap.empty) {
      const store = docData<Store>(fallbackSnap.docs[0]);
      if (store && store.status !== "archived") return store;
    }
  }

  return null;
}

export async function requireCurrentTenant(): Promise<Store> {
  const tenant = await getCurrentTenant();
  if (!tenant) {
    throw new Error(
      "No tenant resolved for this request - missing/unknown x-tenant-slug or domain. Check middleware.ts, or set DEV_TENANT_SLUG in .env.local for local dev."
    );
  }
  if (tenant.status !== "active") {
    throw new Error(`Tenant "${tenant.slug}" is not active (status: ${tenant.status}).`);
  }
  return tenant;
}

export async function getCurrentTenantId(): Promise<string | null> {
  return (await getCurrentTenant())?.id ?? null;
}
