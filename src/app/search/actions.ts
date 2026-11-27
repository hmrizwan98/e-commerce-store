"use server";

import { searchProductsByName } from "@/lib/firebase/repositories/products";

export interface LiveSearchResult {
  id: string;
  name: string;
  slug: string;
  price: number;
  compareAtPrice?: number;
  image?: string;
}

/**
 * Fast debounced search action for the header search dropdown.
 * Tenant-scoped via searchProductsByName -> tenantCollection('products').
 */
export async function searchLiveProducts(query: string, limit = 5): Promise<LiveSearchResult[]> {
  const q = (query || "").trim();
  if (q.length < 2) return [];

  try {
    const products = await searchProductsByName(q, limit);
    return products.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      price: p.price,
      compareAtPrice: p.compareAtPrice,
      image: p.images?.[0],
    }));
  } catch (err) {
    console.error("[searchLiveProducts] query error:", err);
    return [];
  }
}

