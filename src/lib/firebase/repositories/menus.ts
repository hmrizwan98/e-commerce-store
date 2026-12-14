import "server-only";
import { storefrontCached } from "@/lib/cache/storefront-cache";
import { tenantCollection } from "../tenant-scope";
import type { Menu, NavItem } from "@/types/nav";

const COLLECTION = "menus";

async function getMenuUncached(id: "header" | "footer"): Promise<NavItem[]> {
  const snap = await (await tenantCollection(COLLECTION)).doc(id).get();
  if (!snap.exists) return [];
  const data = snap.data() as Menu | undefined;
  return data?.items ?? [];
}

/** Like getMenu, but `null` when the store has never saved this menu - so the storefront can
 * tell "never set up" (show the starter menu) from "deliberately emptied" (show nothing). */
async function getMenuOrNullUncached(id: "header" | "footer"): Promise<NavItem[] | null> {
  const snap = await (await tenantCollection(COLLECTION)).doc(id).get();
  if (!snap.exists) return null;
  const data = snap.data() as Menu | undefined;
  return data?.items ?? [];
}

// Storefront data cache (src/lib/cache/storefront-cache.ts): served from the per-store cache on
// storefront pages, live everywhere else (admin, actions, cart/checkout...). Cleared on every
// write to this store's content.
export const getMenu = storefrontCached("getMenu", getMenuUncached);
export const getMenuOrNull = storefrontCached("getMenuOrNull", getMenuOrNullUncached);
