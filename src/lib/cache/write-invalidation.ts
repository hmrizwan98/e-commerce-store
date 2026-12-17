import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { invalidateAdminCache, invalidateStoreCache, invalidateSuperAdminCache } from "./cache-tags";

/**
 * Safety net for the storefront data cache: after ANY successful Firestore commit that
 * touched a store's storefront content, that store's cache tag is cleared - whichever code
 * path wrote it (admin forms, bulk import, supplier sync, order stock decrement, Super Admin,
 * theme installer...). So a new write path can't silently leave stale data on the storefront.
 *
 * Every write in the Admin SDK - doc.set/update/delete/create, collection.add, batch.commit,
 * runTransaction, BulkWriter - ends in WriteBatch._commit(), which is the one method wrapped.
 * Each queued op records its docPath, read before the commit and acted on only after it succeeds.
 *
 * Only content the storefront shows counts: orders, customers, visitors, analytics,
 * notifications, messages... never clear it (that would empty the cache on every visit/order).
 */

/** stores/{id}/<collection>/... whose writes change what the storefront shows. */
const STOREFRONT_CONTENT_COLLECTIONS = new Set([
  "products", // incl. products/{id}/variants - price, stock, images
  "categories",
  "brands",
  "collections",
  "pages", // incl. pages/{id}/sections
  "faqs",
  "testimonials",
  "homepageSections",
  "menus",
  "siteSettings",
  "themeSettings",
  "themes",
  "banners",
  "announcementBars",
]);

/** The store whose storefront cache a write to `docPath` makes stale, or null. Pure; exported for tests. */
export function storeIdForWritePath(docPath: string): string | null {
  const seg = docPath.split("/");
  if (seg[0] !== "stores" || !seg[1]) return null;
  if (seg.length === 2) return seg[1]; // the store document itself (name, status, domains...)
  const collection = seg[2];
  if (!STOREFRONT_CONTENT_COLLECTIONS.has(collection)) return null;
  // The theme customizer's unpublished draft is invisible to visitors.
  if (collection === "themeSettings" && seg[3] === "draft") return null;
  return seg[1];
}

/**
 * Extra collections whose writes make the Store Admin cache (admin-cache.ts) stale: on top of
 * all storefront content (incl. the theme draft), orders, customers and store notifications -
 * admin pages show order totals, top sellers, guest buyers, stock and the bell/new-order
 * badges. Visitor/analytics/session writes never clear it (they happen on every page view).
 */
const ADMIN_EXTRA_COLLECTIONS = new Set(["orders", "customers", "notifications"]);

/** The store whose Store Admin cache a write to `docPath` makes stale, or null. Pure; exported for tests. */
export function adminStoreIdForWritePath(docPath: string): string | null {
  const seg = docPath.split("/");
  if (seg[0] !== "stores" || !seg[1]) return null;
  if (seg.length === 2) return seg[1];
  const collection = seg[2];
  return STOREFRONT_CONTENT_COLLECTIONS.has(collection) || ADMIN_EXTRA_COLLECTIONS.has(collection) ? seg[1] : null;
}

const HOOK_KEY = Symbol.for("webriiz.storefrontCacheWriteHook");

type BatchLike = { _ops?: { docPath?: unknown }[]; _commit: (...args: unknown[]) => Promise<unknown> };

export function installStorefrontInvalidationHook(db: Firestore): void {
  const proto = Object.getPrototypeOf(db.batch()) as BatchLike & Record<symbol, boolean>;
  if (!proto || proto[HOOK_KEY] || typeof proto._commit !== "function") return;
  const originalCommit = proto._commit;
  proto._commit = async function (this: BatchLike, ...args: unknown[]) {
    const storeIds = new Set<string>();
    const adminIds = new Set<string>();
    let storeDocWritten = false;
    try {
      for (const op of this._ops ?? []) {
        if (typeof op.docPath !== "string") continue;
        if (/^stores\/[^/]+$/.test(op.docPath)) storeDocWritten = true; // name/status/plan changed
        const id = storeIdForWritePath(op.docPath);
        if (id) storeIds.add(id);
        const adminId = adminStoreIdForWritePath(op.docPath);
        if (adminId) adminIds.add(adminId);
      }
    } catch {
      // Never let the hook interfere with a write.
    }
    const result = await originalCommit.apply(this, args);
    // invalidateStoreCache() clears that store's admin tag too; only the rest (orders, customers,
    // theme draft) need the admin tag on its own.
    storeIds.forEach((id) => invalidateStoreCache(id));
    adminIds.forEach((id) => {
      if (!storeIds.has(id)) invalidateAdminCache(id);
    });
    if (storeDocWritten) invalidateSuperAdminCache();
    return result;
  };
  proto[HOOK_KEY] = true;
}
