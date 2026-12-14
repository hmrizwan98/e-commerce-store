/**
 * Zero-dependency constant shared between middleware.ts (Edge runtime) and
 * src/lib/tenant/current.ts (Node runtime, server-only) - keep this file free
 * of any "server-only" or firebase-admin imports so middleware.ts stays Edge-safe.
 */
export const TENANT_SLUG_HEADER = "x-tenant-slug";

/**
 * TEMPORARY / PREVIEW SIGNAL - set by middleware.ts only inside the /store/{slug}
 * or /frontstore/{slug} path preview branches, read by layout.tsx to distinguish
 * "no tenant because this is the platform's own marketing domain" (existing behavior)
 * from "no tenant because this specific /store/{slug} names an unknown store" (should 404).
 */
export const TENANT_CUSTOM_DOMAIN_HEADER = "x-tenant-custom-domain";
export const IS_ADMIN_HOST_HEADER = "x-is-admin-host";
export const IS_SUPER_ADMIN_HOST_HEADER = "x-is-superadmin-host";
export const FRONTSTORE_PREVIEW_HEADER = "x-frontstore-preview";
export const FRONTSTORE_COOKIE = "frontstore_tenant";


/** The path+query the visitor actually requested on a platform subdomain (before any
 * admin-host rewrite) - lets the root layout redirect {slug}.ROOT_DOMAIN visitors to the
 * same page on the store's own custom domain. Set only by middleware.ts. */
export const ORIGINAL_PATH_HEADER = "x-webriiz-original-path";

/** The pathname the visitor requested (before any rewrite). Set only by middleware.ts - the
 * storefront data cache (src/lib/cache/storefront-cache.ts) reads it to keep cart, checkout,
 * account and order-tracking pages on live data. */
export const REQUEST_PATH_HEADER = "x-webriiz-request-path";
