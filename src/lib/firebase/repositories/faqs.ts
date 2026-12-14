import "server-only";
import { storefrontCached } from "@/lib/cache/storefront-cache";
import { tenantCollection } from "../tenant-scope";
import { docData } from "./utils";
import { safeQuery } from "./safe-query";
import type { FaqItem } from "@/types/faq";

const COLLECTION = "faqs";

async function getActiveFaqsUncached(): Promise<FaqItem[]> {
  return safeQuery("getActiveFaqs", [], async () => {
    const snap = await (await tenantCollection(COLLECTION))
      .where("isActive", "==", true)
      .orderBy("order", "asc")
      .get();
    return snap.docs.map((doc) => docData<FaqItem>(doc)).filter((f): f is FaqItem => f !== null);
  }, []);
}

// --- Admin ---

export async function getFaqById(id: string): Promise<FaqItem | null> {
  const doc = await (await tenantCollection(COLLECTION)).doc(id).get();
  return docData<FaqItem>(doc);
}

export async function getAllFaqsForAdmin(): Promise<FaqItem[]> {
  const snap = await (await tenantCollection(COLLECTION)).orderBy("order", "asc").get();
  return snap.docs.map((doc) => docData<FaqItem>(doc)).filter((f): f is FaqItem => f !== null);
}

// Storefront data cache (src/lib/cache/storefront-cache.ts): served from the per-store cache on
// storefront pages, live everywhere else (admin, actions, cart/checkout...). Cleared on every
// write to this store's content.
export const getActiveFaqs = storefrontCached("getActiveFaqs", getActiveFaqsUncached);
