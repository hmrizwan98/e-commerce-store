import "server-only";
import { storefrontCached } from "@/lib/cache/storefront-cache";
import { tenantCollection } from "@/lib/firebase/tenant-scope";
import { docData } from "./utils";
import { safeQuery } from "./safe-query";
import type { HomepageSection } from "@/types/homepage-section";

const COLLECTION = "homepageSections";

async function getActiveHomepageSectionsUncached(): Promise<HomepageSection[]> {
  return safeQuery("getActiveHomepageSections", [], async () => {
    const col = await tenantCollection(COLLECTION);
    const snap = await col.where("isActive", "==", true).orderBy("order", "asc").get();

    return snap.docs
      .map((doc) => docData<HomepageSection>(doc))
      .filter((s): s is HomepageSection => s !== null);
  }, []);
}

export async function getAllHomepageSectionsForAdmin(): Promise<HomepageSection[]> {
  const col = await tenantCollection(COLLECTION);
  const snap = await col.orderBy("order", "asc").get();

  return snap.docs
    .map((doc) => docData<HomepageSection>(doc))
    .filter((s): s is HomepageSection => s !== null);
}

export async function getHomepageSectionById(id: string): Promise<HomepageSection | null> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc(id).get();
  return docData<HomepageSection>(doc);
}

// Storefront data cache (src/lib/cache/storefront-cache.ts): served from the per-store cache on
// storefront pages, live everywhere else (admin, actions, cart/checkout...). Cleared on every
// write to this store's content.
export const getActiveHomepageSections = storefrontCached("getActiveHomepageSections", getActiveHomepageSectionsUncached);
