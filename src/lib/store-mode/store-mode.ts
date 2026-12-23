import type { Store, StoreMode } from "@/types/store";

/** Store Admin pages that only make sense for a store that sells online. */
export const ECOMMERCE_ONLY_ADMIN_PATHS = [
  "/admin/orders",
  "/admin/customers",
  "/admin/finance",
  "/admin/inventory",
  "/admin/dropshipping",
] as const;

/** Settings tabs about selling (delivery, payment, platform fees, tax, order emails). */
export const ECOMMERCE_ONLY_SETTINGS_TABS = ["Shipping", "Courier", "Payments", "Commission", "Tax", "Email Templates"] as const;

/** Storefront pages that only exist to buy something. */
export const ECOMMERCE_ONLY_STOREFRONT_PATHS = ["/cart", "/checkout"] as const;

export function isStoreMode(v: unknown): v is StoreMode {
  return v === "ecommerce" || v === "catalogue";
}

/** Older stores have no storeMode -> they are online stores, exactly as before. */
export function storeModeOf(store: Pick<Store, "storeMode"> | null | undefined): StoreMode {
  return store?.storeMode === "catalogue" ? "catalogue" : "ecommerce";
}

export function isCatalogueStore(store: Pick<Store, "storeMode"> | null | undefined): boolean {
  return storeModeOf(store) === "catalogue";
}

/** True when `pathname` is (or is under) one of `paths`. */
export function pathIsUnder(pathname: string, paths: readonly string[]): boolean {
  return paths.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

/** Store Assistant topics that only apply to an online store (beyond the ones whose route is an
 * online-store-only page): delivery, payment, tax, commission, order emails, variants, discounts. */
const ECOMMERCE_ONLY_ASSISTANT_TOPICS = new Set([
  "courier_integration",
  "tax_settings",
  "shipping_settings",
  "payment_settings",
  "commission_settings",
  "order_confirmation_email",
  "email_templates",
  "product_variants",
  "discount_badge",
  "discount_coupons",
  "storefront_customer_accounts",
]);

/** True when a Store Assistant topic is about selling online (hidden for catalogue websites). */
export function isEcommerceOnlyAssistantTopic(topic: { id: string; route?: string }): boolean {
  if (ECOMMERCE_ONLY_ASSISTANT_TOPICS.has(topic.id)) return true;
  const path = (topic.route ?? "").split("?")[0];
  return Boolean(path) && pathIsUnder(path, ECOMMERCE_ONLY_ADMIN_PATHS);
}
