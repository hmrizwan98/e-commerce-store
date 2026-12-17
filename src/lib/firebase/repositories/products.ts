import "server-only";
import { storefrontCached } from "@/lib/cache/storefront-cache";
import { adminCached } from "@/lib/cache/admin-cache";
import { readNumberedPage } from "./paged-query";
import { buildFilterFacets, type FacetProduct, type FilterFacets } from "@/lib/filters/facets";
import { FieldPath, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { tenantCollection } from "@/lib/firebase/tenant-scope";
import { docData } from "./utils";
import { safeQuery } from "./safe-query";
import { getCategories } from "./categories";
import { getCurrentTenant } from "@/lib/tenant/current";
import { requestMemo } from "@/lib/request-cache";
import type { Product, ProductVariant } from "@/types/product";

const COLLECTION = "products";

async function getFeaturedProductsUncached(limit = 8): Promise<Product[]> {
  return safeQuery("getFeaturedProducts", [], async () => {
    const col = await tenantCollection(COLLECTION);
    const snap = await col
      .where("status", "==", "active")
      .where("isDeleted", "==", false)
      .where("isFeatured", "==", true)
      .limit(limit)
      .get();

    return snap.docs
      .map((doc) => docData<Product>(doc))
      .filter((p): p is Product => p !== null);
  }, [limit]);
}

async function getFlaggedProducts(flag: "isNewArrival" | "isBestSeller" | "isOnSale", limit: number): Promise<Product[]> {
  return safeQuery(`getFlaggedProducts:${flag}`, [], async () => {
    const col = await tenantCollection(COLLECTION);
    const snap = await col
      .where("status", "==", "active")
      .where("isDeleted", "==", false)
      .where(flag, "==", true)
      .limit(limit)
      .get();

    return snap.docs
      .map((doc) => docData<Product>(doc))
      .filter((p): p is Product => p !== null);
  });
}

async function getNewArrivalProductsUncached(limit = 8): Promise<Product[]> {
  return getFlaggedProducts("isNewArrival", limit);
}

async function getBestSellerProductsUncached(limit = 8): Promise<Product[]> {
  return getFlaggedProducts("isBestSeller", limit);
}

async function getOnSaleProductsUncached(limit = 8): Promise<Product[]> {
  return getFlaggedProducts("isOnSale", limit);
}

async function getProductsUncached(limit = 24): Promise<Product[]> {
  return safeQuery("getProducts", [], async () => {
    const col = await tenantCollection(COLLECTION);
    const snap = await col
      .where("status", "==", "active")
      .where("isDeleted", "==", false)
      .limit(limit)
      .get();

    return snap.docs
      .map((doc) => docData<Product>(doc))
      .filter((p): p is Product => p !== null);
  });
}

async function getProductBySlugUncached(slug: string): Promise<Product | null> {
  const col = await tenantCollection(COLLECTION);
  const snap = await col
    .where("slug", "==", slug)
    .limit(1)
    .get();

  if (snap.empty) return null;
  const product = docData<Product>(snap.docs[0]);
  if (!product || product.isDeleted || product.status !== "active") return null;
  return product;
}

async function getProductVariantsUncached(
  productId: string
): Promise<ProductVariant[]> {
  const col = await tenantCollection(COLLECTION);
  const snap = await col
    .doc(productId)
    .collection("variants")
    .orderBy("order", "asc")
    .get();

  return snap.docs
    .map((doc) => docData<ProductVariant>(doc))
    .filter((v): v is ProductVariant => v !== null);
}

/**
 * Prefers the admin's explicit `relatedProductIds` (Shopify-style manual
 * override) if set; otherwise falls back to same-category products, topped
 * up with featured products if fewer than `minCount` matches are found (e.g.
 * a niche category with only 1-2 other items) - keeps "related products"
 * from ever looking sparse.
 */
async function getRelatedProductsUncached(
  product: Pick<Product, "id" | "categoryIds" | "relatedProductIds">,
  limit = 8,
  minCount = 4
): Promise<Product[]> {
  const col = await tenantCollection(COLLECTION);

  if (product.relatedProductIds?.length) {
    const docs = await Promise.all(
      product.relatedProductIds
        .slice(0, limit)
        .map((id) => col.doc(id).get())
    );
    const manual = docs
      .map((doc) => docData<Product>(doc))
      .filter(
        (p): p is Product =>
          p !== null && p.id !== product.id && !p.isDeleted && p.status === "active"
      );
    if (manual.length) return manual;
  }

  if (!product.categoryIds.length) {
    return (await getFeaturedProducts(limit)).filter((p) => p.id !== product.id);
  }

  const related = await safeQuery("getRelatedProducts", [] as Product[], async () => {
    const snap = await col
      .where("status", "==", "active")
      .where("isDeleted", "==", false)
      .where("categoryIds", "array-contains", product.categoryIds[0])
      .limit(limit + 1)
      .get();

    return snap.docs
      .map((doc) => docData<Product>(doc))
      .filter((p): p is Product => p !== null && p.id !== product.id)
      .slice(0, limit);
  });

  if (related.length >= minCount) return related;

  const seen = new Set(related.map((p) => p.id));
  const featured = await getFeaturedProducts(limit);
  for (const p of featured) {
    if (related.length >= limit) break;
    if (p.id === product.id || seen.has(p.id)) continue;
    related.push(p);
    seen.add(p.id);
  }
  return related;
}

async function getProductsByIdsUncached(ids: string[], limit = 8): Promise<Product[]> {
  if (!ids.length) return [];
  const col = await tenantCollection(COLLECTION);
  const refs = ids.slice(0, limit).map((id) => col.doc(id));
  const docs = await col.firestore.getAll(...refs);
  return docs
    .map((doc) => docData<Product>(doc))
    .filter((p): p is Product => p !== null && !p.isDeleted && p.status === "active");
}

export interface SearchProductsParams {
  category?: string; // category display name - resolved to a categoryId below
  categories?: string[]; // multiple category names or IDs
  categoryId?: string; // use directly when the caller already has the id (skips the name lookup)
  brand?: string; // brandId
  color?: string[];
  size?: string[];
  inStock?: boolean;
  sale?: boolean;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  sort?: "price-asc" | "price-desc" | "newest" | "featured" | "rating";
  page?: number;
  pageSize?: number;
}

export interface SearchProductsResult {
  products: Product[];
  total: number;
  totalPages: number;
}

/**
 * Firestore can only apply a range/inequality filter on ONE field per query,
 * and the first orderBy must match that field when present. Firestore also
 * allows AT MOST ONE array-contains/array-contains-any clause per query -
 * category (array-contains), color, and size (both array-contains-any)
 * cannot be combined as three separate real filters. So: category is always
 * a real Firestore filter when present; color/size are real Firestore
 * filters only when category is absent AND at most one of them is requested
 * - the moment more than one array-type facet is active at once, every
 * facet after the first is applied as an in-memory refinement over the
 * fetched page instead, the same trade-off already accepted for `minRating`
 * below. brand/inStock/sale remain real Firestore filters (no array-type
 * conflict); price range is the one allowed range filter (and forces
 * ordering by price).
 */
async function searchProductsUncached(
  params: SearchProductsParams
): Promise<SearchProductsResult> {
  const tenant = await getCurrentTenant();
  const cacheKey = `searchProducts:${tenant?.id ?? "default"}:${JSON.stringify(params)}`;

  return requestMemo(cacheKey, async () => {
    const pageSize = params.pageSize ?? 24;
    const safePage = Math.min(20, Math.max(1, Number(params.page) || 1));

    const col = await tenantCollection(COLLECTION);
    let query: FirebaseFirestore.Query = col
      .where("status", "==", "active")
      .where("isDeleted", "==", false);

    // Resolve category or multiple categories
    const categoryNames = params.categories?.length
      ? params.categories
      : params.category
      ? [params.category]
      : [];

    const targetCategoryIds: string[] = [];
    if (params.categoryId) {
      targetCategoryIds.push(params.categoryId);
    }
    if (categoryNames.length > 0) {
      const allCats = await getCategories();
      for (const name of categoryNames) {
        const match = allCats.find(
          (c) => c.name.toLowerCase() === name.toLowerCase() || c.id === name || c.slug === name
        );
        if (match && !targetCategoryIds.includes(match.id)) {
          targetCategoryIds.push(match.id);
        }
      }
      if (targetCategoryIds.length === 0) {
        return { products: [], total: 0, totalPages: 1 };
      }
    }

    const colorValues = params.color?.length ? params.color.map((c) => c.toLowerCase()).slice(0, 10) : undefined;
    const sizeValues = params.size?.length ? params.size.map((s) => s.toLowerCase()).slice(0, 10) : undefined;

    // At most one array-type facet becomes a real Firestore filter; any others
    // are refined in-memory below (same shape as the minRating refinement).
    let inMemoryColor: string[] | undefined;
    let inMemorySize: string[] | undefined;

    if (targetCategoryIds.length === 1) {
      query = query.where("categoryIds", "array-contains", targetCategoryIds[0]);
      inMemoryColor = colorValues;
      inMemorySize = sizeValues;
    } else if (targetCategoryIds.length > 1) {
      query = query.where("categoryIds", "array-contains-any", targetCategoryIds.slice(0, 10));
      inMemoryColor = colorValues;
      inMemorySize = sizeValues;
    } else if (colorValues) {
      query = query.where("colorFacets", "array-contains-any", colorValues);
      inMemorySize = sizeValues;
    } else if (sizeValues) {
      query = query.where("sizeFacets", "array-contains-any", sizeValues);
    }

    if (params.brand) {
      query = query.where("brandId", "==", params.brand);
    }

    if (params.inStock) {
      query = query.where("stock", ">", 0);
    }

    if (params.sale) {
      query = query.where("badge", "==", "sale");
    }

    const hasPriceRange = params.minPrice != null || params.maxPrice != null;
    if (hasPriceRange) {
      if (params.minPrice != null) query = query.where("price", ">=", params.minPrice);
      if (params.maxPrice != null) query = query.where("price", "<=", params.maxPrice);
      query = query.orderBy("price", params.sort === "price-desc" ? "desc" : "asc");
    } else {
      switch (params.sort) {
        case "price-asc":
          query = query.orderBy("price", "asc");
          break;
        case "price-desc":
          query = query.orderBy("price", "desc");
          break;
        case "rating":
          query = query.orderBy("rating", "desc");
          break;
        case "newest":
        default:
          query = query.orderBy("createdAt", "desc");
      }
    }

    return safeQuery("searchProducts", { products: [], total: 0, totalPages: 1 }, async () => {
      try {
        const countSnap = await query.count().get();
        const total = countSnap.data().count;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));

        const snap = await query
          .offset((safePage - 1) * pageSize)
          .limit(pageSize)
          .get();

        let products = snap.docs
          .map((doc) => docData<Product>(doc))
          .filter((p): p is Product => p !== null);

        if (inMemoryColor) {
          products = products.filter((p) => p.colorFacets?.some((c) => inMemoryColor!.includes(c.toLowerCase())));
        }
        if (inMemorySize) {
          products = products.filter((p) => p.sizeFacets?.some((s) => inMemorySize!.includes(s.toLowerCase())));
        }
        if (params.minRating != null) {
          products = products.filter((p) => (p.rating ?? 0) >= params.minRating!);
        }

        // Float featured products to top when default or featured sort is requested
        if (!params.sort || params.sort === "featured") {
          products.sort((a, b) => {
            if (Boolean(b.isFeatured) !== Boolean(a.isFeatured)) {
              return b.isFeatured ? 1 : -1;
            }
            return 0;
          });
        }

        return { products, total, totalPages };
      } catch (err) {
        console.warn("[searchProducts] indexed query failed, falling back to resilient in-memory query:", err);
        // Resilient fallback: uses only basic single-field filters which never require composite indexes
        let fallbackQuery = col
          .where("status", "==", "active")
          .where("isDeleted", "==", false);

        if (targetCategoryIds.length === 1) {
          fallbackQuery = fallbackQuery.where("categoryIds", "array-contains", targetCategoryIds[0]);
        } else if (targetCategoryIds.length > 1) {
          fallbackQuery = fallbackQuery.where("categoryIds", "array-contains-any", targetCategoryIds.slice(0, 10));
        }

        const fallbackSnap = await fallbackQuery.limit(500).get();
        let allProducts = fallbackSnap.docs
          .map((doc) => docData<Product>(doc))
          .filter((p): p is Product => p !== null);

        if (params.brand) {
          allProducts = allProducts.filter((p) => p.brandId === params.brand);
        }
        if (params.inStock) {
          allProducts = allProducts.filter((p) => (p.stock ?? 0) > 0);
        }
        if (params.sale) {
          allProducts = allProducts.filter((p) => p.badge === "sale" || p.isOnSale === true);
        }
        if (params.minPrice != null) {
          allProducts = allProducts.filter((p) => p.price >= params.minPrice!);
        }
        if (params.maxPrice != null) {
          allProducts = allProducts.filter((p) => p.price <= params.maxPrice!);
        }
        if (colorValues?.length) {
          allProducts = allProducts.filter((p) => p.colorFacets?.some((c) => colorValues.includes(c.toLowerCase())));
        }
        if (sizeValues?.length) {
          allProducts = allProducts.filter((p) => p.sizeFacets?.some((s) => sizeValues.includes(s.toLowerCase())));
        }
        if (params.minRating != null) {
          allProducts = allProducts.filter((p) => (p.rating ?? 0) >= params.minRating!);
        }

        const getTimestampMillis = (val: any): number => {
          if (!val) return 0;
          if (typeof val === "number") return val;
          if (typeof val.toMillis === "function") return val.toMillis();
          if (typeof val._seconds === "number") return val._seconds * 1000;
          return 0;
        };

        switch (params.sort) {
          case "price-asc":
            allProducts.sort((a, b) => a.price - b.price);
            break;
          case "price-desc":
            allProducts.sort((a, b) => b.price - a.price);
            break;
          case "rating":
            allProducts.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
            break;
          case "newest":
            allProducts.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
            break;
          default:
            allProducts.sort((a, b) => {
              if (Boolean(b.isFeatured) !== Boolean(a.isFeatured)) {
                return b.isFeatured ? 1 : -1;
              }
              return getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
            });
        }

        const total = allProducts.length;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const paginated = allProducts.slice((safePage - 1) * pageSize, safePage * pageSize);

        return { products: paginated, total, totalPages };
      }
    });
  });
}

// --- Admin ---

export async function getProductById(id: string): Promise<Product | null> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc(id).get();
  return docData<Product>(doc);
}

export interface AdminProductsCursor {
  /** nameLower (string) for the search branch, updatedAt millis (number) for the
   * default branch - whichever field that branch actually sorts by. */
  value: number | string;
  id: string;
}

export interface AdminProductSearchParams {
  q?: string;
  status?: "draft" | "active" | "archived";
  categoryId?: string;
  brandId?: string;
  trashed?: boolean; // true = only isDeleted docs, false/undefined = only non-deleted
  pageSize?: number;
  startAfter?: AdminProductsCursor;
  /** Previous page: the page ending just before this row (cheap - reads one page). */
  endBefore?: AdminProductsCursor;
  /** 1-based page number. Without a cursor: page 1 and the last page are read
   * cheaply; any other page uses offset(), which Firestore bills as reads for
   * the skipped rows too, so the UI only does that for a direct number jump. */
  page?: number;
}

export interface AdminProductSearchResult {
  products: Product[];
  total: number;
  hasMore: boolean;
}

/**
 * Cursor-paginated - startAfter(...) + limit(pageSize+1), never offset(). The two
 * mutually-exclusive branches (search vs default) sort by different fields (nameLower
 * asc vs updatedAt desc); neither is provably unique (many products can share a name or
 * be updated in the same instant), so both add an explicit document-ID tiebreaker
 * matching each branch's own sort direction - Firestore already appends `__name__` as an
 * implicit final index component to every query, so this doesn't change what the
 * existing indexes already support (verified empirically). Note: the `term + ""` range
 * upper-bound below is the pre-existing behavior (exact-match only, not a "starts with"
 * prefix search like this codebase's other search fields use) - preserved exactly as-is,
 * not fixed here, since that's a pre-existing correctness question unrelated to this
 * offset-to-cursor pagination change.
 */
export async function searchAdminProducts(
  params: AdminProductSearchParams
): Promise<AdminProductSearchResult> {
  const pageSize = params.pageSize ?? 20;

  const col = await tenantCollection(COLLECTION);
  let baseQuery: FirebaseFirestore.Query = col
    .where("isDeleted", "==", Boolean(params.trashed));

  if (params.status) {
    baseQuery = baseQuery.where("status", "==", params.status);
  }
  if (params.categoryId) {
    baseQuery = baseQuery.where("categoryIds", "array-contains", params.categoryId);
  }
  if (params.brandId) {
    baseQuery = baseQuery.where("brandId", "==", params.brandId);
  }

  const term = params.q?.trim().toLowerCase();
  const isSearch = !!term;
  if (term) {
    baseQuery = baseQuery
      .where("nameLower", ">=", term)
      .where("nameLower", "<=", term + "")
      .orderBy("nameLower", "asc")
      .orderBy(FieldPath.documentId(), "asc");
  } else {
    baseQuery = baseQuery.orderBy("updatedAt", "desc").orderBy(FieldPath.documentId(), "desc");
  }

  return safeQuery("searchAdminProducts", { products: [], total: 0, hasMore: false }, async () => {
    const countSnap = await baseQuery.count().get();
    const total = countSnap.data().count;

    const { docs, page, totalPages } = await readNumberedPage(baseQuery, {
      total,
      pageSize,
      page: params.page,
      startAfter: params.startAfter,
      endBefore: params.endBefore,
      toValue: (c) => (isSearch ? c.value : Timestamp.fromMillis(c.value as number)),
    });

    const products = docs.map((doc) => docData<Product>(doc)).filter((p): p is Product => p !== null);
    return { products, total, hasMore: page < totalPages };
  });
}

async function getInventoryProductsUncached(): Promise<Product[]> {
  return safeQuery("getInventoryProducts", [], async () => {
    const col = await tenantCollection(COLLECTION);
    const snap = await col
      .where("isDeleted", "==", false)
      .where("trackInventory", "==", true)
      .select("name", "sku", "stock", "lowStockThreshold", "images")
      .get();

    return snap.docs
      .map((doc) => docData<Product>(doc))
      .filter((p): p is Product => p !== null)
      .sort((a, b) => a.stock - b.stock);
  });
}

/** Admin Inventory / analytics alerts: cached per store, cleared by any product write. */
export const getInventoryProducts = adminCached("getInventoryProducts", getInventoryProductsUncached);

/**
 * Dashboard "Low stock" card: only the lowest-stock tracked products, not the whole catalogue.
 * A single-field range on `stock` (no composite index), lowest first; deleted / untracked /
 * above-threshold products are dropped here.
 */
async function getLowStockPreviewUncached(limit = 8): Promise<Product[]> {
  return safeQuery("getLowStockPreview", [], async () => {
    const col = await tenantCollection(COLLECTION);
    const snap = await col
      .where("stock", "<=", LOW_STOCK_SCAN_MAX)
      .orderBy("stock", "asc")
      .limit(LOW_STOCK_SCAN_LIMIT)
      .select("name", "sku", "stock", "lowStockThreshold", "images", "isDeleted", "trackInventory")
      .get();
    return snap.docs
      .map((doc) => docData<Product>(doc))
      .filter((p): p is Product => p !== null && p.isDeleted !== true && p.trackInventory === true)
      .filter((p) => p.stock <= (p.lowStockThreshold ?? 5))
      .slice(0, limit);
  });
}
/** Highest "low stock" threshold the dashboard looks for, and how many low-stock docs it scans. */
const LOW_STOCK_SCAN_MAX = 100;
const LOW_STOCK_SCAN_LIMIT = 40;
export const getLowStockPreview = adminCached("getLowStockPreview", getLowStockPreviewUncached);

export async function isSkuTaken(sku: string, excludeProductId?: string): Promise<boolean> {
  const col = await tenantCollection(COLLECTION);
  const snap = await col.where("sku", "==", sku).limit(2).get();
  return snap.docs.some((doc) => doc.id !== excludeProductId);
}

export async function searchProductsByName(q: string, limit = 24): Promise<Product[]> {
  const term = q.trim().toLowerCase();
  if (!term) return getProducts(limit);

  return safeQuery("searchProductsByName", [], async () => {
    const col = await tenantCollection(COLLECTION);
    
    // 1. Fast indexed prefix query on nameLower
    const prefixSnap = await col
      .where("status", "==", "active")
      .where("isDeleted", "==", false)
      .where("nameLower", ">=", term)
      .where("nameLower", "<=", term + "\uf8ff")
      .limit(limit)
      .get();

    const prefixResults = prefixSnap.docs
      .map((doc) => docData<Product>(doc))
      .filter((p): p is Product => p !== null);

    if (prefixResults.length >= limit) {
      return prefixResults;
    }

    // 2. Substring & multi-keyword match fallback across active products
    const seenIds = new Set(prefixResults.map((p) => p.id));
    const allActiveSnap = await col
      .where("status", "==", "active")
      .where("isDeleted", "==", false)
      .limit(100)
      .get();

    const words = term.split(/\s+/).filter(Boolean);
    const keywordMatches: Product[] = [];

    for (const doc of allActiveSnap.docs) {
      if (seenIds.has(doc.id)) continue;
      const product = docData<Product>(doc);
      if (!product) continue;

      const nameLower = (product.nameLower || product.name || "").toLowerCase();
      const descLower = (product.description || "").toLowerCase();
      const skuLower = (product.sku || "").toLowerCase();
      const tagsStr = Array.isArray(product.tags) ? product.tags.join(" ").toLowerCase() : "";

      const matchesAllWords = words.every(
        (w) => nameLower.includes(w) || descLower.includes(w) || skuLower.includes(w) || tagsStr.includes(w)
      );

      if (matchesAllWords) {
        keywordMatches.push(product);
        if (prefixResults.length + keywordMatches.length >= limit) break;
      }
    }

    return [...prefixResults, ...keywordMatches];
  }, [q, limit]);
}

/** For Super Admin store deletion, which needs an arbitrary store's product IDs (to join
 * against the storeId-less `reviews` collection) regardless of the current request's own
 * tenant - mirrors getDeploymentMetadataByStoreId()'s direct-by-id access. `.select()` with
 * no fields pulls document IDs only, no product data. */
export async function getProductIdsForStore(storeId: string): Promise<string[]> {
  const snap = await adminDb().collection("stores").doc(storeId).collection(COLLECTION).select().get();
  return snap.docs.map((doc) => doc.id);
}

/**
 * Filter options from this store's active products (colours, sizes, price range, categories
 * that have products) - used by the product filters on collection/search pages and the
 * homepage "trending" grid instead of hardcoded demo values. One lean read (only the fields
 * needed), capped, cached 30s per store.
 */
async function getFilterFacetsUncached(): Promise<FilterFacets> {
  const empty: FilterFacets = { colors: [], sizes: [], priceRange: null, categoryIds: [] };
  return safeQuery(
    "getFilterFacets",
    empty,
    async () => {
      const col = await tenantCollection(COLLECTION);
      const snap = await col
        .where("status", "==", "active")
        .where("isDeleted", "==", false)
        .select("price", "colorFacets", "sizeFacets", "categoryIds")
        .limit(1000)
        .get();
      return buildFilterFacets(snap.docs.map((d) => d.data() as FacetProduct));
    },
    []
  );
}

// Storefront data cache (src/lib/cache/storefront-cache.ts): served from the per-store cache on
// storefront pages, live everywhere else (admin, actions, cart/checkout...). Cleared on every
// write to this store's content.
export const getFeaturedProducts = storefrontCached("getFeaturedProducts", getFeaturedProductsUncached);
export const getNewArrivalProducts = storefrontCached("getNewArrivalProducts", getNewArrivalProductsUncached);
export const getBestSellerProducts = storefrontCached("getBestSellerProducts", getBestSellerProductsUncached);
export const getOnSaleProducts = storefrontCached("getOnSaleProducts", getOnSaleProductsUncached);
export const getProducts = storefrontCached("getProducts", getProductsUncached);
export const getProductBySlug = storefrontCached("getProductBySlug", getProductBySlugUncached);
export const getProductVariants = storefrontCached("getProductVariants", getProductVariantsUncached);
export const getRelatedProducts = storefrontCached("getRelatedProducts", getRelatedProductsUncached);
export const getProductsByIds = storefrontCached("getProductsByIds", getProductsByIdsUncached);
export const searchProducts = storefrontCached("searchProducts", searchProductsUncached);
export const getFilterFacets = storefrontCached("getFilterFacets", getFilterFacetsUncached);
