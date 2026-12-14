import "server-only";
import { storefrontCached } from "@/lib/cache/storefront-cache";
import { tenantCollection } from "@/lib/firebase/tenant-scope";
import { docData } from "./utils";
import { safeQuery } from "./safe-query";
import type { Category } from "@/types/category";

const COLLECTION = "categories";

async function getCategoriesUncached(): Promise<Category[]> {
  return safeQuery("getCategories", [], async () => {
    const col = await tenantCollection(COLLECTION);
    const snap = await col
      .where("isActive", "==", true)
      .where("isDeleted", "==", false)
      .orderBy("order", "asc")
      .get();

    return snap.docs
      .map((doc) => docData<Category>(doc))
      .filter((c): c is Category => c !== null);
  }, []);
}

async function getHomepageCategoriesUncached(): Promise<Category[]> {
  const categories = await getCategories();
  return categories.filter((c) => c.showOnHomepage);
}

async function getCategoryBySlugUncached(slug: string): Promise<Category | null> {
  const col = await tenantCollection(COLLECTION);
  const snap = await col.where("slug", "==", slug).limit(1).get();

  if (snap.empty) return null;
  return docData<Category>(snap.docs[0]);
}

// --- Admin ---

export async function getCategoryById(id: string): Promise<Category | null> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc(id).get();
  return docData<Category>(doc);
}

async function getCategoriesByIdsUncached(ids: string[]): Promise<Category[]> {
  if (!ids.length) return [];
  const col = await tenantCollection(COLLECTION);
  const refs = ids.map((id) => col.doc(id));
  const docs = await col.firestore.getAll(...refs);
  return docs
    .map((doc) => docData<Category>(doc))
    .filter((c): c is Category => c !== null && c.isActive && !c.isDeleted);
}

/**
 * Cheap server-side counts (Firestore .count() aggregation, not document
 * reads) for the categories actually being rendered - only called when a
 * homepage section's "Show product count" toggle is on, so it's zero extra
 * cost otherwise. Reuses the same status/isDeleted/categoryIds fields as the
 * existing composite index used by searchProducts's category filter.
 */
async function getCategoryProductCountsUncached(categoryIds: string[]): Promise<Record<string, number>> {
  if (!categoryIds.length) return {};
  const productsCol = await tenantCollection("products");
  const entries = await Promise.all(
    categoryIds.map(async (id) =>
      safeQuery(`getCategoryProductCounts:${id}`, [id, 0] as const, async () => {
        const snap = await productsCol
          .where("categoryIds", "array-contains", id)
          .where("isDeleted", "==", false)
          .where("status", "==", "active")
          .count()
          .get();
        return [id, snap.data().count] as const;
      })
    )
  );
  return Object.fromEntries(entries);
}

export async function getAllCategoriesForAdmin(includeDeleted = false): Promise<Category[]> {
  return safeQuery("getAllCategoriesForAdmin", [], async () => {
    const col = await tenantCollection(COLLECTION);
    let query = col.orderBy("order", "asc") as FirebaseFirestore.Query;
    if (!includeDeleted) {
      query = query.where("isDeleted", "==", false);
    }
    const snap = await query.get();
    return snap.docs
      .map((doc) => docData<Category>(doc))
      .filter((c): c is Category => c !== null);
  });
}

// Storefront data cache (src/lib/cache/storefront-cache.ts): served from the per-store cache on
// storefront pages, live everywhere else (admin, actions, cart/checkout...). Cleared on every
// write to this store's content.
export const getCategories = storefrontCached("getCategories", getCategoriesUncached);
export const getHomepageCategories = storefrontCached("getHomepageCategories", getHomepageCategoriesUncached);
export const getCategoryBySlug = storefrontCached("getCategoryBySlug", getCategoryBySlugUncached);
export const getCategoriesByIds = storefrontCached("getCategoriesByIds", getCategoriesByIdsUncached);
export const getCategoryProductCounts = storefrontCached("getCategoryProductCounts", getCategoryProductCountsUncached);
