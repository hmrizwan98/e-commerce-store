import "server-only";
import { redirect } from "next/navigation";
import { getCurrentTenant } from "@/lib/tenant/current";
import { isCatalogueStore } from "./store-mode";

/**
 * Store Admin sections that only an online store has (orders, customers, finance, inventory,
 * dropshipping). On a catalogue website a direct link sends the admin to the dashboard.
 * getCurrentTenant() is request-memoized, so this adds no read.
 */
export async function requireEcommerceAdminSection(): Promise<void> {
  const tenant = await getCurrentTenant().catch(() => null);
  if (isCatalogueStore(tenant)) redirect("/admin");
}
