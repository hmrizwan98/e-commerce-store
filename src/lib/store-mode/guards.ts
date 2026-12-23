import "server-only";
import { redirect } from "next/navigation";
import { getCurrentTenant } from "@/lib/tenant/current";
import { isCatalogueStore } from "./store-mode";

/**
 * Catalogue websites have no cart, checkout, customer accounts or order tracking. A direct link
 * to one of those pages goes to the product list instead. getCurrentTenant() is request-memoized
 * (the layout already loaded it), so this costs no extra read.
 */
export async function redirectIfCatalogueStore(to: string = "/collection"): Promise<void> {
  const tenant = await getCurrentTenant().catch(() => null);
  if (isCatalogueStore(tenant)) redirect(to);
}

/** Server-side "online store only" check for order-taking code paths. */
export async function assertNotCatalogueStore(): Promise<void> {
  const tenant = await getCurrentTenant().catch(() => null);
  if (isCatalogueStore(tenant)) throw new Error("This website doesn't take online orders. Please contact the store.");
}
