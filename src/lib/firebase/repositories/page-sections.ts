import "server-only";
import { storefrontCached } from "@/lib/cache/storefront-cache";
import { tenantCollection } from "../tenant-scope";
import { docData } from "./utils";
import { safeQuery } from "./safe-query";
import type { PageSection } from "@/types/page-section";

async function collection(pageId: string) {
  return (await tenantCollection("pages")).doc(pageId).collection("sections");
}

async function getActivePageSectionsUncached(pageId: string): Promise<PageSection[]> {
  return safeQuery("getActivePageSections", [], async () => {
    const snap = await (await collection(pageId)).where("isActive", "==", true).orderBy("order", "asc").get();
    return snap.docs
      .map((doc) => docData<PageSection>(doc))
      .filter((s): s is PageSection => s !== null);
  }, [pageId]);
}

// --- Admin ---

export async function getAllPageSectionsForAdmin(pageId: string): Promise<PageSection[]> {
  const snap = await (await collection(pageId)).orderBy("order", "asc").get();
  return snap.docs
    .map((doc) => docData<PageSection>(doc))
    .filter((s): s is PageSection => s !== null);
}

// Storefront data cache (src/lib/cache/storefront-cache.ts): served from the per-store cache on
// storefront pages, live everywhere else (admin, actions, cart/checkout...). Cleared on every
// write to this store's content.
export const getActivePageSections = storefrontCached("getActivePageSections", getActivePageSectionsUncached);
