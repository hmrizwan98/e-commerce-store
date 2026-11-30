"use server";

import { revalidatePath } from "next/cache";
import { ProductInputError, productSaveError, duplicateSlugMessage, isNextControlFlowError, type ProductSaveResult } from "@/lib/products/product-save";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { tenantCollection } from "@/lib/firebase/tenant-scope";
import { requireAdmin } from "@/lib/firebase/require-admin";
import { stripUndefined, docData } from "@/lib/firebase/repositories/utils";
import { deleteImagesByUrls, diffRemovedImages } from "@/lib/images/cleanup";
import { getProductById } from "@/lib/firebase/repositories/products";
import { logProductActivity } from "@/lib/firebase/repositories/product-activity-logs";
import { generateSku } from "@/lib/firebase/services/sku-generator";
import { requireCurrentTenant } from "@/lib/tenant/current";
import { getProductCost, setProductCost } from "@/lib/products/private-cost";
import {
  queueProductExport,
  queueProductImport,
  executeProductBulkImport,
  executeProductBulkExport,
} from "@/lib/firebase/services/product-bulk-service";
import type {
  BulkImportProductItem,
  BulkImportResult,
  BulkExportResult,
} from "@/types/product-bulk-operation";
import type {
  Product,
  ProductAttribute,
  ProductBadge,
  ProductStatusValue,
  ProductVariant,
  OutOfStockBehavior,
} from "@/types/product";

export interface ProductVariantInput {
  attributeSelections: Record<string, string>;
  sku?: string;
  price?: number;
  compareAtPrice?: number;
  image?: string;
  stock: number;
  isDefault?: boolean;
}

export interface ProductFormInput {
  hideDiscountBadge?: boolean;
  name: string;
  slug: string;
  description: string;
  shortDescription?: string;
  sku?: string;
  barcode?: string;
  brandId?: string;
  categoryIds: string[];
  tags: string[];
  images: string[];
  videoUrl?: string;
  status: ProductStatusValue;
  badge?: ProductBadge;
  price: number;
  compareAtPrice?: number;
  stock: number;
  trackInventory: boolean;
  lowStockThreshold?: number;
  isFeatured?: boolean;
  isNewArrival?: boolean;
  isBestSeller?: boolean;
  isOnSale?: boolean;
  relatedProductIds?: string[];
  crossSellProductIds?: string[];
  upsellProductIds?: string[];
  frequentlyBoughtWithProductIds?: string[];
  seoTitle?: string;
  seoDescription?: string;
  costPrice?: number;
  supplierId?: string;
  collectionIds?: string[];
  reservedStock?: number;
  outOfStockBehavior?: OutOfStockBehavior;
  scheduledPublishAt?: number | null;
  attributes: ProductAttribute[];
  hasVariants: boolean;
  variants: ProductVariantInput[];
}

function computeFacets(attributes: ProductAttribute[], name: string) {
  const colorFacets: string[] = [];
  const sizeFacets: string[] = [];
  for (const attr of attributes) {
    const values = attr.values.map((v) => (typeof v === "string" ? v : v.label).toLowerCase());
    if (attr.type === "color") colorFacets.push(...values);
    if (attr.name.trim().toLowerCase() === "size") sizeFacets.push(...values);
  }
  return { colorFacets, sizeFacets, nameLower: name.trim().toLowerCase() };
}

/** Server-side range guard - the admin form already prevents negative input, but a
 * direct Server Action call (or a client bug) shouldn't be able to persist a negative
 * price/stock, since checkout trusts these fields as authoritative. */
function validateProductNumbers(input: {
  price: number;
  compareAtPrice?: number;
  costPrice?: number;
  stock: number;
  reservedStock?: number;
  lowStockThreshold?: number;
}) {
  const checks: [string, number | undefined][] = [
    ["Price", input.price],
    ["Compare-at price", input.compareAtPrice],
    ["Cost price", input.costPrice],
    ["Stock", input.stock],
    ["Reserved stock", input.reservedStock],
    ["Low stock threshold", input.lowStockThreshold],
  ];
  for (const [label, value] of checks) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
      throw new ProductInputError(`${label} cannot be negative.`);
    }
  }
}

function revalidateStorefront(slug?: string) {
  revalidatePath("/admin/products");
  revalidatePath("/");
  revalidatePath("/collection");
  revalidatePath("/collection-2");
  revalidatePath("/search");
  revalidatePath("/category/[slug]", "page");
  if (slug) revalidatePath(`/product/${slug}`);
}

async function currentStoreRef() {
  const tenant = await requireCurrentTenant();
  return adminDb().collection("stores").doc(tenant.id);
}

async function writeVariants(productId: string, variants: ProductVariantInput[]) {
  const col = await tenantCollection("products");
  const ref = col.doc(productId);
  const existing = await ref.collection("variants").get();
  const batch = adminDb().batch();
  existing.docs.forEach((d) => batch.delete(d.ref));
  variants.forEach((v, i) => {
    const vRef = ref.collection("variants").doc();
    batch.set(vRef, stripUndefined({ ...v, productId, order: i }));
  });
  await batch.commit();
}

export async function createProduct(input: ProductFormInput): Promise<string> {
  const decoded = await requireAdmin();
  validateProductNumbers(input);
  // costPrice is private: it goes to the server-only productPrivate doc, never the public product doc.
  const { variants, costPrice, ...rest } = input;
  const facets = computeFacets(input.attributes, input.name);
  const col = await tenantCollection("products");

  // One product per slug in this store. Without this, a second click while the first save was
  // still running created an identical product (e.g. three "steel-bucket" products), and the
  // storefront could only ever open one of them. Deleted (trashed) products don't count.
  const sameSlug = await col.where("slug", "==", input.slug).limit(10).get();
  if (sameSlug.docs.some((d) => d.data().isDeleted !== true)) {
    throw new ProductInputError(duplicateSlugMessage(input.slug));
  }

  const ref = col.doc();

  await ref.set({
    ...stripUndefined({ ...rest, ...facets }),
    rating: 0,
    numberOfReviews: 0,
    isDeleted: false,
    deletedAt: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  if (input.hasVariants && variants.length) {
    await writeVariants(ref.id, variants);
  }
  if (costPrice !== undefined) await setProductCost(await currentStoreRef(), ref.id, costPrice);

  revalidateStorefront(input.slug);
  await logProductActivity(ref.id, "created", decoded.uid);
  return ref.id;
}

/**
 * What the product form calls: same creation as createProduct, but the outcome is RETURNED
 * (not thrown) so the merchant sees the real reason in production - a thrown Server Action
 * error's message is hidden by Next.js in production builds.
 */
export async function createProductAction(input: ProductFormInput): Promise<ProductSaveResult> {
  try {
    const id = await createProduct(input);
    return { ok: true, id };
  } catch (err) {
    if (isNextControlFlowError(err)) throw err;
    if (!(err instanceof ProductInputError)) console.error("[createProduct] failed", err);
    return { ok: false, error: productSaveError(err) };
  }
}

export async function updateProduct(id: string, input: ProductFormInput): Promise<void> {
  const decoded = await requireAdmin();
  validateProductNumbers(input);
  const { variants, costPrice, ...rest } = input;
  const facets = computeFacets(input.attributes, input.name);
  const col = await tenantCollection("products");
  const ref = col.doc(id);

  const before = docData<Product>(await ref.get());
  const beforeVariantImages = (await ref.collection("variants").get()).docs.map(
    (d) => d.data().image as string | undefined
  );

  await ref.update({
    ...stripUndefined({ ...rest, ...facets }),
    updatedAt: FieldValue.serverTimestamp(),
  });

  await writeVariants(id, input.hasVariants ? variants : []);
  // Saves/clears the private cost and removes any legacy public copy.
  await setProductCost(await currentStoreRef(), id, costPrice);
  revalidateStorefront(input.slug);
  await logProductActivity(id, "updated", decoded.uid);

  const newVariantImages = input.hasVariants ? variants.map((v) => v.image) : [];
  await deleteImagesByUrls([
    ...diffRemovedImages(before?.images ?? [], input.images),
    ...diffRemovedImages(beforeVariantImages, newVariantImages),
  ]);
}

export async function softDeleteProduct(id: string, slug?: string): Promise<void> {
  const decoded = await requireAdmin();
  const col = await tenantCollection("products");
  await col
    .doc(id)
    .update({ isDeleted: true, deletedAt: Date.now(), updatedAt: FieldValue.serverTimestamp() });
  revalidateStorefront(slug);
  await logProductActivity(id, "trashed", decoded.uid);
}

export async function restoreProduct(id: string, slug?: string): Promise<void> {
  const decoded = await requireAdmin();
  const col = await tenantCollection("products");
  await col
    .doc(id)
    .update({ isDeleted: false, deletedAt: null, updatedAt: FieldValue.serverTimestamp() });
  revalidateStorefront(slug);
  await logProductActivity(id, "restored", decoded.uid);
}

/**
 * Distinct from softDeleteProduct/restoreProduct, which keep the doc (and
 * its images) around for the trash/restore flow. This hard-deletes the
 * product doc and its variants, and cleans up every associated Storage
 * image - meant for a "Delete permanently" action on an already-trashed
 * product.
 */
export async function permanentlyDeleteProduct(id: string): Promise<void> {
  const decoded = await requireAdmin();
  const col = await tenantCollection("products");
  const ref = col.doc(id);
  const product = docData<Product>(await ref.get());
  const variantsSnap = await ref.collection("variants").get();
  const variantImages = variantsSnap.docs
    .map((d) => docData<ProductVariant>(d))
    .map((v) => v?.image);

  const batch = adminDb().batch();
  variantsSnap.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(ref);
  await batch.commit();

  await deleteImagesByUrls([...(product?.images ?? []), ...variantImages]);
  revalidateStorefront(product?.slug);
  await logProductActivity(id, "permanently_deleted", decoded.uid);
}

export async function adjustProductStock(id: string, stock: number): Promise<void> {
  const decoded = await requireAdmin();
  if (!Number.isFinite(stock) || stock < 0) {
    throw new Error("Stock cannot be negative.");
  }
  const col = await tenantCollection("products");
  const ref = col.doc(id);
  const existing = await ref.get();
  await ref.update({ stock, updatedAt: FieldValue.serverTimestamp() });
  revalidatePath("/admin/inventory");
  revalidateStorefront(existing.data()?.slug as string | undefined);
  await logProductActivity(id, "stock_adjusted", decoded.uid, { newStock: String(stock) });
}

/** Suggests a SKU - admin can still type their own; nothing forces auto-generation. */
export async function generateProductSku(productName: string, excludeProductId?: string): Promise<string> {
  await requireAdmin();
  return generateSku(productName, excludeProductId);
}

/**
 * Duplicates a product (and its variants subcollection) as a new draft - same field-by-field
 * copy shape as the existing duplicateBanner()/duplicateTestimonial() patterns. sku/barcode
 * are cleared (never copied) so the duplicate never collides with the original.
 */
export async function duplicateProduct(id: string): Promise<string> {
  const decoded = await requireAdmin();
  const product = await getProductById(id);
  if (!product) throw new Error("Product not found");

  const col = await tenantCollection("products");
  const ref = col.doc();
  const slug = `${product.slug}-copy-${Date.now().toString(36)}`;

  await ref.set({
    ...stripUndefined({
      name: `${product.name} (copy)`,
      slug,
      description: product.description,
      shortDescription: product.shortDescription,
      barcode: undefined,
      sku: undefined,
      brandId: product.brandId,
      categoryIds: product.categoryIds,
      collectionIds: product.collectionIds,
      supplierId: product.supplierId,
      tags: product.tags,
      images: product.images,
      videoUrl: product.videoUrl,
      badge: product.badge,
      price: product.price,
      compareAtPrice: product.compareAtPrice,
      stock: product.stock,
      trackInventory: product.trackInventory,
      lowStockThreshold: product.lowStockThreshold,
      outOfStockBehavior: product.outOfStockBehavior,
      attributes: product.attributes,
      hasVariants: product.hasVariants,
      relatedProductIds: product.relatedProductIds,
      crossSellProductIds: product.crossSellProductIds,
      upsellProductIds: product.upsellProductIds,
      frequentlyBoughtWithProductIds: product.frequentlyBoughtWithProductIds,
      seoTitle: product.seoTitle,
      seoDescription: product.seoDescription,
      colorFacets: product.colorFacets,
      sizeFacets: product.sizeFacets,
      nameLower: `${product.name} (copy)`.trim().toLowerCase(),
    }),
    status: "draft" satisfies ProductStatusValue,
    isFeatured: false,
    isNewArrival: false,
    isBestSeller: false,
    isOnSale: false,
    rating: 0,
    numberOfReviews: 0,
    isDeleted: false,
    deletedAt: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  const store = await currentStoreRef();
  const cost = await getProductCost(store, id, product.costPrice);
  if (cost !== undefined) await setProductCost(store, ref.id, cost);

  if (product.hasVariants) {
    const variantsSnap = await col.doc(id).collection("variants").get();
    if (!variantsSnap.empty) {
      const batch = adminDb().batch();
      variantsSnap.docs.forEach((doc) => {
        const data = doc.data() as ProductVariant;
        batch.set(ref.collection("variants").doc(), {
          ...stripUndefined({ ...data, sku: undefined }),
          productId: ref.id,
        });
      });
      await batch.commit();
    }
  }

  revalidateStorefront();
  await logProductActivity(ref.id, "duplicated", decoded.uid, { sourceProductId: id });
  return ref.id;
}

// --- Bulk import/export (architecture only - see product-bulk-service.ts) ---

export async function requestProductExport(): Promise<void> {
  await requireAdmin();
  await queueProductExport();
  revalidatePath("/admin/products/bulk");
}

export async function requestProductImport(fileName?: string): Promise<void> {
  await requireAdmin();
  await queueProductImport(fileName);
  revalidatePath("/admin/products/bulk");
}

export async function executeProductBulkImportAction(
  items: BulkImportProductItem[],
  fileName?: string
): Promise<BulkImportResult> {
  await requireAdmin();
  const result = await executeProductBulkImport(items, fileName);
  revalidatePath("/admin/products");
  revalidatePath("/admin/products/bulk");
  revalidatePath("/collection");
  revalidatePath("/");
  return result;
}

export async function executeProductBulkExportAction(): Promise<BulkExportResult> {
  await requireAdmin();
  const result = await executeProductBulkExport();
  revalidatePath("/admin/products/bulk");
  return result;
}
