"use server";

import { revalidatePath } from "next/cache";
import { revalidateCurrentStorefront } from "@/lib/cache/storefront-cache";
import type { DocumentReference } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { requireAdmin } from "@/lib/firebase/require-admin";
import { requireCurrentTenant } from "@/lib/tenant/current";
import { checkRateLimit } from "@/lib/firebase/rate-limit";
import { tenantCollection } from "@/lib/firebase/tenant-scope";
import { isNextControlFlowError, productSaveError } from "@/lib/products/product-save";
import { SecretBoxError } from "@/lib/secrets/secret-box";
import { HhcApiError, type HhcProductSort } from "@/lib/integrations/hhc/hhc-client";
import { connectHhc, disconnectHhc, getHhcClient, type HhcConnectionView } from "@/lib/integrations/hhc/hhc-connection";
import { claimHhcImport, completeHhcImport, getImportedHhcIds, releaseHhcClaim } from "@/lib/integrations/hhc/hhc-import";
import {
  mapHhcProduct,
  slugify,
  validatePricingRule,
  type HhcBusinessProfile,
  type HhcCategory,
  type HhcSupplier,
  type HhcCity,
  type PricingRule,
} from "@/lib/integrations/hhc/hhc-data";
import { listCostChanges, repriceHhcProduct, syncHhcProducts, type SyncSummary } from "@/lib/integrations/hhc/hhc-sync";
import {
  decideRcp,
  getHhcFulfilment,
  getRcpWithOrders,
  linkExistingHhcOrder,
  markHhcOrderNotSent,
  previewHhcOrder,
  sendOrderToHhc,
  syncHhcOrderStatuses,
  type HhcFulfilment,
  type SendInput,
} from "@/lib/integrations/hhc/hhc-orders";
import { logOrderActivity } from "@/lib/firebase/repositories/order-activity-logs";
import { createProduct } from "../products/actions";

/**
 * HHC Dropshipping admin actions. The store is always the server-resolved tenant, the HHC app
 * key never leaves the server, and every call is rate-limited per store + admin. Results are
 * returned (not thrown) so the admin sees the real reason in production.
 */

type Fail = { success: false; error: string };

async function context(bucket: "hhc-connect" | "hhc-api" | "hhc-import") {
  const decoded = await requireAdmin();
  const tenant = await requireCurrentTenant();
  const limit = await checkRateLimit(bucket, `${tenant.id}:${decoded.uid}`);
  if (!limit.allowed) throw new HhcApiError("Too many requests - please wait a few minutes and try again.", 429);
  return { uid: decoded.uid, tenant, store: adminDb().collection("stores").doc(tenant.id) };
}

function fail(err: unknown, fallback: string): Fail {
  if (isNextControlFlowError(err)) throw err;
  if (err instanceof HhcApiError || err instanceof SecretBoxError) return { success: false, error: err.message };
  console.error("[hhc]", fallback, err instanceof Error ? err.message : err);
  return { success: false, error: fallback };
}

async function requireClient(store: DocumentReference) {
  const client = await getHhcClient(store);
  if (!client) throw new HhcApiError("Connect your HHC account first.", 0);
  return client;
}

export async function connectHhcAction(input: { appKey: string; websiteUrl: string }): Promise<{ success: true; view: HhcConnectionView } | Fail> {
  try {
    const { uid, store } = await context("hhc-connect");
    const view = await connectHhc(store, { appKey: String(input?.appKey ?? ""), websiteUrl: String(input?.websiteUrl ?? "") }, uid);
    revalidatePath("/admin/dropshipping");
    return { success: true, view };
  } catch (err) {
    return fail(err, "Couldn't connect to HHC.");
  }
}

export async function disconnectHhcAction(): Promise<{ success: true } | Fail> {
  try {
    const { store } = await context("hhc-connect");
    await disconnectHhc(store);
    revalidatePath("/admin/dropshipping");
    return { success: true };
  } catch (err) {
    return fail(err, "Couldn't disconnect HHC.");
  }
}

/** What the catalog grid needs - no descriptions, nothing private. */
export interface HhcCatalogItem {
  id: number;
  name: string;
  thumbnail?: string;
  wholesalePrice: number;
  suggestedPrice?: number;
  quantity: number;
  stockStatus: string;
  supplierName: string;
  supplierCity: string;
  pdr?: number;
  type: "simple" | "variable";
  variationCount: number;
  /** Our product id when already imported. */
  importedProductId?: string;
}

export async function searchHhcProductsAction(q: {
  search?: string;
  categoryId?: number;
  supplierId?: number;
  sort?: HhcProductSort;
  page?: number;
}): Promise<{ success: true; items: HhcCatalogItem[]; page: number; total: number; perPage: number } | Fail> {
  try {
    const { store } = await context("hhc-api");
    const client = await requireClient(store);
    const categoryId = Number.isInteger(q?.categoryId) && (q.categoryId as number) > 0 ? q.categoryId : undefined;
    const supplierId = Number.isInteger(q?.supplierId) && (q.supplierId as number) > 0 ? q.supplierId : undefined;
    const result = await client.listProducts({ search: typeof q?.search === "string" ? q.search : undefined, categoryId, supplierId, sort: q?.sort && ["newest", "price_asc", "price_desc", "name"].includes(q.sort) ? q.sort : undefined, page: q?.page, perPage: 24 });
    const imported = await getImportedHhcIds(store, result.items.map((p) => p.id));
    return {
      success: true,
      page: result.page,
      total: result.total,
      perPage: result.perPage,
      items: result.items.map((p) => ({
        id: p.id,
        name: p.name,
        thumbnail: p.thumbnail ?? p.gallery[0],
        wholesalePrice: p.wholesalePrice,
        suggestedPrice: p.suggestedPrice,
        quantity: p.quantity,
        stockStatus: p.stockStatus,
        supplierName: p.supplierName,
        supplierCity: p.supplierCity,
        pdr: p.pdr,
        type: p.type,
        variationCount: p.variations.length,
        ...(imported[p.id] ? { importedProductId: imported[p.id] } : {}),
      })),
    };
  } catch (err) {
    return fail(err, "Couldn't load HHC products.");
  }
}

export async function getHhcCategoriesAction(): Promise<{ success: true; categories: HhcCategory[] } | Fail> {
  try {
    const { store } = await context("hhc-api");
    const client = await requireClient(store);
    return { success: true, categories: await client.listCategories() };
  } catch (err) {
    return fail(err, "Couldn't load HHC categories.");
  }
}

/** HHC suppliers for the catalog's supplier filter (search narrows it; max 100 per call). */
export async function getHhcSuppliersAction(q: { search?: string } = {}): Promise<{ success: true; suppliers: HhcSupplier[]; total: number } | Fail> {
  try {
    const { store } = await context("hhc-api");
    const client = await requireClient(store);
    const r = await client.listSuppliers({ search: typeof q?.search === "string" ? q.search : undefined });
    return { success: true, suppliers: r.items, total: r.total };
  } catch (err) {
    return fail(err, "Couldn't load HHC suppliers.");
  }
}

async function uniqueSlug(name: string, hhcId: number): Promise<string> {
  const products = await tenantCollection("products");
  const base = slugify(name);
  for (const candidate of [base, `${base}-${hhcId}`, `${base}-${hhcId}-${Date.now().toString(36)}`]) {
    const same = await products.where("slug", "==", candidate).limit(5).get();
    if (!same.docs.some((d) => d.data().isDeleted !== true)) return candidate;
  }
  throw new HhcApiError("Couldn't create a unique product link - please try again.", 409);
}

/**
 * Imports one HHC product: re-fetched from HHC on the server (the browser's copy is never
 * trusted), priced with the store's markup, created as a normal product (images stay on HHC's
 * CDN - no Cloudinary storage), and linked in the server-only supplierLinks collection.
 */
export async function importHhcProductAction(input: {
  hhcProductId: number;
  pricing: PricingRule;
  status: "draft" | "active";
  /** Optional store category for the new product (must belong to this store). */
  categoryId?: string;
}): Promise<{ success: true; productId: string; warnings: string[] } | Fail> {
  let claimed: { store: DocumentReference; id: number } | null = null;
  try {
    const { uid, store } = await context("hhc-import");
    const hhcProductId = Number(input?.hhcProductId);
    if (!Number.isInteger(hhcProductId) || hhcProductId <= 0) throw new HhcApiError("Invalid HHC product.", 400);
    const pricing: PricingRule = { type: input?.pricing?.type, value: Number(input?.pricing?.value) };
    const pricingError = validatePricingRule(pricing);
    if (pricingError) throw new HhcApiError(pricingError, 400);
    const status = input?.status === "active" ? "active" : "draft";
    let categoryId: string | undefined;
    if (input?.categoryId) {
      if (typeof input.categoryId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(input.categoryId)) throw new HhcApiError("Invalid category.", 400);
      const cat = await store.collection("categories").doc(input.categoryId).get();
      if (!cat.exists || cat.data()?.isDeleted === true) throw new HhcApiError("That category no longer exists - choose another.", 400);
      categoryId = input.categoryId;
    }
    const client = await requireClient(store);

    const claim = await claimHhcImport(store, hhcProductId, uid);
    if (!claim.ok) {
      throw new HhcApiError(claim.reason === "imported" ? "This product is already in your store." : "This product is being imported right now.", 409);
    }
    claimed = { store, id: hhcProductId };

    const hhcProduct = await client.getProductById(hhcProductId);
    const slug = await uniqueSlug(hhcProduct.name, hhcProductId);
    const mapped = mapHhcProduct(hhcProduct, pricing, { slug, status });
    if (categoryId) mapped.input.categoryIds = [categoryId];
    const productId = await createProduct(mapped.input);
    const now = Date.now();
    await completeHhcImport(store, { ...mapped.link, productId, importedAt: now, importedBy: uid, lastSyncedAt: now });
    claimed = null;
    return { success: true, productId, warnings: mapped.warnings };
  } catch (err) {
    if (claimed) await releaseHhcClaim(claimed.store, claimed.id).catch(() => undefined);
    if (isNextControlFlowError(err)) throw err;
    if (err instanceof HhcApiError || err instanceof SecretBoxError) return { success: false, error: err.message };
    // createProduct's own validation errors (e.g. duplicate slug) have readable messages.
    return { success: false, error: productSaveError(err) };
  }
}

// ---------------------------------------------------------------------------------------------
// Phase 2 - stock/cost sync
// ---------------------------------------------------------------------------------------------

export async function syncHhcNowAction(): Promise<{ success: true; summary: SyncSummary; orders: { checked: number; trackingAdded: number; statusAdvanced: number } } | Fail> {
  try {
    const { store } = await context("hhc-api");
    const client = await requireClient(store);
    const deadline = Date.now() + 45_000;
    const summary = await syncHhcProducts(store, client, { limit: 60, deadline });
    const orders = await syncHhcOrderStatuses(store, client, { deadline });
    revalidatePath("/admin/products");
    revalidatePath("/admin/dropshipping");
    revalidateCurrentStorefront();
    revalidatePath("/admin/orders");
    return { success: true, summary, orders: { checked: orders.checked, trackingAdded: orders.trackingAdded, statusAdvanced: orders.statusAdvanced } };
  } catch (err) {
    return fail(err, "Couldn't sync with HHC.");
  }
}

export async function listHhcCostChangesAction(): Promise<{ success: true; items: { productId: string; name: string; price: number; from: number; to: number }[] } | Fail> {
  try {
    const { store } = await context("hhc-api");
    const changes = await listCostChanges(store);
    const snaps = changes.length ? await store.firestore.getAll(...changes.map((c) => store.collection("products").doc(c.productId))) : [];
    const byId = new Map(snaps.map((s) => [s.id, s.data() as { name?: string; price?: number; isDeleted?: boolean } | undefined]));
    return {
      success: true,
      items: changes
        .filter((c) => byId.get(c.productId) && byId.get(c.productId)?.isDeleted !== true)
        .map((c) => ({ productId: c.productId, name: byId.get(c.productId)?.name ?? "", price: byId.get(c.productId)?.price ?? 0, from: c.from, to: c.to })),
    };
  } catch (err) {
    return fail(err, "Couldn't load cost changes.");
  }
}

export async function repriceHhcProductAction(productId: string): Promise<{ success: true; price: number } | Fail> {
  try {
    const { store } = await context("hhc-api");
    const client = await requireClient(store);
    if (typeof productId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(productId)) throw new HhcApiError("Invalid product.", 400);
    const r = await repriceHhcProduct(store, productId, client);
    revalidatePath("/admin/products");
    revalidateCurrentStorefront();
    return { success: true, price: r.price };
  } catch (err) {
    return fail(err, "Couldn't update the price.");
  }
}

// ---------------------------------------------------------------------------------------------
// Phase 3/4 - orders, tracking, RCP
// ---------------------------------------------------------------------------------------------

const validOrderId = (id: unknown) => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id);

export async function getHhcOrderOptionsAction(bulky = false): Promise<{ success: true; cities: HhcCity[]; profiles: HhcBusinessProfile[] } | Fail> {
  try {
    const { store } = await context("hhc-api");
    const client = await requireClient(store);
    const [cities, profiles] = await Promise.all([client.listCourierCities({ bulky: bulky === true }), client.listBusinessProfiles()]);
    return { success: true, cities, profiles };
  } catch (err) {
    return fail(err, "Couldn't load HHC cities and business profiles.");
  }
}

export async function previewHhcOrderAction(orderId: string, input: SendInput) {
  try {
    if (!validOrderId(orderId)) throw new HhcApiError("Invalid order.", 400);
    const { store } = await context("hhc-api");
    const client = await requireClient(store);
    return { success: true as const, preview: await previewHhcOrder(store, client, orderId, input) };
  } catch (err) {
    return fail(err, "Couldn't get HHC's cost preview.");
  }
}

export async function sendOrderToHhcAction(orderId: string, input: SendInput): Promise<{ success: true; fulfilment: HhcFulfilment } | Fail> {
  try {
    if (!validOrderId(orderId)) throw new HhcApiError("Invalid order.", 400);
    const { uid, store } = await context("hhc-import");
    const client = await requireClient(store);
    const fulfilment = await sendOrderToHhc(store, client, orderId, input, uid);
    await logOrderActivity(orderId, "shipment_updated", uid, { field: "hhc-dropshipping", hhcOrderId: String(fulfilment.hhcOrderId ?? "") });
    revalidatePath(`/admin/orders/${orderId}`);
    return { success: true, fulfilment };
  } catch (err) {
    if (validOrderId(orderId)) revalidatePath(`/admin/orders/${orderId}`);
    return fail(err, "Couldn't send the order to HHC.");
  }
}

export async function refreshHhcOrderAction(orderId: string): Promise<{ success: true; fulfilment: HhcFulfilment | null } | Fail> {
  try {
    if (!validOrderId(orderId)) throw new HhcApiError("Invalid order.", 400);
    const { store } = await context("hhc-api");
    const client = await requireClient(store);
    await syncHhcOrderStatuses(store, client, { onlyOrderId: orderId, maxPages: 10 });
    revalidatePath(`/admin/orders/${orderId}`);
    return { success: true, fulfilment: await getHhcFulfilment(store, orderId) };
  } catch (err) {
    return fail(err, "Couldn't refresh the HHC status.");
  }
}

export async function resolveUncertainHhcSendAction(
  orderId: string,
  resolution: { kind: "not_sent" } | { kind: "found"; hhcOrderId: number }
): Promise<{ success: true } | Fail> {
  try {
    if (!validOrderId(orderId)) throw new HhcApiError("Invalid order.", 400);
    const { uid, store } = await context("hhc-api");
    if (resolution?.kind === "found") await linkExistingHhcOrder(store, orderId, Number(resolution.hhcOrderId), uid);
    else await markHhcOrderNotSent(store, orderId);
    revalidatePath(`/admin/orders/${orderId}`);
    return { success: true };
  } catch (err) {
    return fail(err, "Couldn't update the HHC send status.");
  }
}

export async function listHhcRcpAction() {
  try {
    const { store } = await context("hhc-api");
    const client = await requireClient(store);
    return { success: true as const, items: await getRcpWithOrders(store, client) };
  } catch (err) {
    return fail(err, "Couldn't load failed deliveries from HHC.");
  }
}

export async function decideHhcRcpAction(hhcOrderId: number, decision: "reattempt" | "return", reason: string): Promise<{ success: true } | Fail> {
  try {
    const { uid, store } = await context("hhc-import");
    const client = await requireClient(store);
    await decideRcp(store, client, Number(hhcOrderId), decision, String(reason ?? ""), uid);
    return { success: true };
  } catch (err) {
    return fail(err, "Couldn't send your decision to HHC.");
  }
}
