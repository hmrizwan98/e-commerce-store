import "server-only";
import { isCatalogueStore } from "@/lib/store-mode/store-mode";
import { readNumberedPage } from "./paged-query";
import { cookies, headers } from "next/headers";
import { randomUUID } from "crypto";
import { AggregateField, FieldPath, Timestamp } from "firebase-admin/firestore";
import { adminDb, adminAuth, serverTimestamp } from "../admin";
import { tenantCollection } from "@/lib/firebase/tenant-scope";
import { adminCached } from "@/lib/cache/admin-cache";
import { docData, stripUndefined } from "./utils";
import { safeQuery } from "./safe-query";
import { computeOrderTotals } from "@/lib/checkout/totals";
import { getShippingSettings, getGeneralSettings, getPaymentSettings, getEmailSettings, getEmailTemplatesSettings, getNotificationsSettings } from "./site-settings";
import { getActiveThemeConfig } from "@/lib/theme/theme-repository";
import { getActiveTheme } from "./themes";
import { isValidEmail } from "@/lib/notifications/email-service";
import { waitUntil } from "@vercel/functions";
import { runOrderVerification } from "./order-verifications";
import { requiresCodVerification } from "@/lib/orders/verification/engine";
import type { Order, OrderItem, OrderAddress, OrderStatus, PaymentMethod, PaymentStatus, ReturnStatus } from "@/types/order";

/**
 * Derives and verifies the authenticated customer's UID from the server context
 * (session cookies or Bearer auth header). Returns verified string UID, or undefined for guest checkouts.
 */
async function getAuthenticatedUserId(): Promise<string | undefined> {
  try {
    const sessionCookie =
      cookies().get("session")?.value ||
      cookies().get("user_session")?.value ||
      cookies().get("customer_session")?.value;
    if (sessionCookie) {
      const decoded = await adminAuth().verifySessionCookie(sessionCookie, true);
      if (decoded?.uid) return decoded.uid;
    }
    const authHeader = headers().get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const idToken = authHeader.split("Bearer ")[1]?.trim();
      if (idToken) {
        const decoded = await adminAuth().verifyIdToken(idToken);
        if (decoded?.uid) return decoded.uid;
      }
    }
  } catch {
    // Guest checkout fallback
  }
  return undefined;
}

const COLLECTION = "orders";

// Advanced Filters - status/paymentStatus/returnStatus stay mutually exclusive
// equality filters (each paired with the existing orderStatus+createdAt-shaped
// composite index) rather than combining, which would need its own new index.
export interface AdminOrdersCursor {
  /** createdAt (millis) for the default/filtered branch, orderNumber for the search
   * branch - whichever field that branch actually sorts by. */
  value: number | string;
  id: string;
}

export interface AdminOrderSearchParams {
  status?: OrderStatus;
  paymentStatus?: PaymentStatus;
  returnStatus?: ReturnStatus;
  dateFrom?: number;
  dateTo?: number;
  search?: string;
  pageSize?: number;
  startAfter?: AdminOrdersCursor;
  /** Previous page - see readNumberedPage(). */
  endBefore?: AdminOrdersCursor;
  /** 1-based page number (numbered pagination). */
  page?: number;
}

export interface AdminOrderSearchResult {
  orders: Order[];
  total: number;
  hasMore: boolean;
}

/**
 * Cursor-paginated - startAfter(...) + limit(pageSize+1), never offset(). The two
 * mutually-exclusive branches (search vs filtered/default) sort by different fields
 * (orderNumber asc vs createdAt desc), so the cursor's `value` means whichever field
 * that branch actually orders by. Both branches add an explicit document-ID tiebreaker
 * (matching each branch's own sort direction) since neither orderNumber (timestamp-
 * derived, ties possible under concurrent checkouts) nor createdAt (a Firestore
 * Timestamp) is provably unique - Firestore already appends `__name__` as an implicit
 * final index component to every query, so this doesn't change what the existing
 * indexes already support (verified empirically). `total` still comes from the same
 * `.count()` aggregation this function already used - not a new/duplicate query - since
 * the existing "Orders (N)" heading already displays it.
 */
export async function searchAdminOrders(
  params: AdminOrderSearchParams
): Promise<AdminOrderSearchResult> {
  const pageSize = params.pageSize ?? 20;

  const ordersCol = await tenantCollection(COLLECTION);
  let baseQuery: FirebaseFirestore.Query = ordersCol;
  const isSearch = !!params.search;

  if (params.search) {
    // Order-number prefix match - the range field and orderBy field are the
    // same, so this needs no new composite index.
    const q = params.search.trim();
    baseQuery = baseQuery
      .where("orderNumber", ">=", q)
      .where("orderNumber", "<=", q + "")
      .orderBy("orderNumber", "asc")
      .orderBy(FieldPath.documentId(), "asc");
  } else {
    if (params.status) {
      baseQuery = baseQuery.where("orderStatus", "==", params.status);
    } else if (params.paymentStatus) {
      baseQuery = baseQuery.where("paymentStatus", "==", params.paymentStatus);
    } else if (params.returnStatus) {
      baseQuery = baseQuery.where("returnStatus", "==", params.returnStatus);
    }
    if (params.dateFrom) {
      baseQuery = baseQuery.where("createdAt", ">=", Timestamp.fromMillis(params.dateFrom));
    }
    if (params.dateTo) {
      baseQuery = baseQuery.where("createdAt", "<=", Timestamp.fromMillis(params.dateTo));
    }
    baseQuery = baseQuery.orderBy("createdAt", "desc").orderBy(FieldPath.documentId(), "desc");
  }

  return safeQuery("searchAdminOrders", { orders: [], total: 0, hasMore: false }, async () => {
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
    const orders = docs.map((doc) => docData<Order>(doc)).filter((o): o is Order => o !== null);

    return { orders, total, hasMore: page < totalPages };
  });
}

export async function getOrderById(id: string): Promise<Order | null> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc(id).get();
  return docData<Order>(doc);
}

export async function getOrderByOrderNumber(orderNumber: string): Promise<Order | null> {
  const col = await tenantCollection(COLLECTION);
  const snap = await col
    .where("orderNumber", "==", orderNumber)
    .limit(1)
    .get();
  if (snap.empty) return null;
  return docData<Order>(snap.docs[0]);
}

export async function getOrdersByUserId(userId: string): Promise<Order[]> {
  return safeQuery("getOrdersByUserId", [], async () => {
    const col = await tenantCollection(COLLECTION);
    const snap = await col
      .where("userId", "==", userId)
      .orderBy("createdAt", "desc")
      .get();
    return snap.docs
      .map((doc) => docData<Order>(doc))
      .filter((o): o is Order => o !== null);
  });
}

/** Read-only - for the Customer CRM to attribute guest-checkout orders to a
 * virtual customer row. Not part of the order lifecycle/workflow. */
export async function getOrdersByGuestEmail(email: string): Promise<Order[]> {
  return safeQuery("getOrdersByGuestEmail", [], async () => {
    const col = await tenantCollection(COLLECTION);
    const snap = await col
      .where("guestEmail", "==", email)
      .orderBy("createdAt", "desc")
      .get();
    return snap.docs
      .map((doc) => docData<Order>(doc))
      .filter((o): o is Order => o !== null);
  });
}

export interface CreateGuestOrderInput {
  items: { productId: string; variantId?: string; quantity: number }[];
  guestName: string;
  guestEmail?: string;
  shippingAddress: OrderAddress;
  paymentMethod: PaymentMethod;
  paymentTransactionRef?: string;
  userId?: string;
  idempotencyKey?: string;
}

export interface CreateGuestOrderResult {
  orderId: string;
  orderNumber: string;
}

import { checkRateLimit } from "@/lib/firebase/rate-limit";
import { getCurrentTenant } from "@/lib/tenant/current";

const MAX_ORDER_LINES = 100;

/** Merges cart lines for the same product + option (quantities added); rejects malformed ids. */
export function mergeOrderLines(lines: CreateGuestOrderInput["items"]): CreateGuestOrderInput["items"] {
  const merged = new Map<string, CreateGuestOrderInput["items"][number]>();
  for (const line of lines) {
    const productId = typeof line?.productId === "string" ? line.productId : "";
    const variantId = typeof line?.variantId === "string" && line.variantId ? line.variantId : undefined;
    if (!productId || productId.includes("/") || variantId?.includes("/")) {
      throw new Error("One of the items in your cart is no longer available.");
    }
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      throw new Error("Item quantity must be a positive whole number.");
    }
    const key = `${productId}::${variantId ?? ""}`;
    const prev = merged.get(key);
    merged.set(key, prev ? { ...prev, quantity: prev.quantity + line.quantity } : { productId, variantId, quantity: line.quantity });
  }
  return Array.from(merged.values());
}

/**
 * Re-validates price/stock server-side from Firestore (never trusts the
 * client-submitted cart) and atomically decrements stock alongside creating
 * the order, so a race between two checkouts can't oversell inventory.
 *
 * Atomically checks `idempotencyKey` inside the transaction to ensure concurrent
 * identical checkout attempts return the exact same created order result without
 * creating duplicate orders or double-decrementing stock.
 *
 * If an authenticated customer context exists, their verified UID is automatically
 * associated with the created order document (userId).
 */
export async function createGuestOrder(input: CreateGuestOrderInput): Promise<CreateGuestOrderResult> {
  if (!Array.isArray(input.items) || !input.items.length) throw new Error("Your cart is empty.");
  // The same product/option sent as two lines would pass the stock check twice but only be
  // deducted once (the second stock write overwrites the first) - merge lines first.
  const items = mergeOrderLines(input.items);
  if (items.length > MAX_ORDER_LINES) throw new Error(`An order can have at most ${MAX_ORDER_LINES} different items.`);

  const verifiedUserId = await getAuthenticatedUserId();
  const reqHeaders = headers();
  const ip = reqHeaders.get("x-forwarded-for")?.split(",")[0].trim() || reqHeaders.get("x-real-ip") || "anonymous";
  const tenant = await getCurrentTenant();
  // Catalogue websites (showcase, no cart) never take online orders - even from a hand-made request.
  if (isCatalogueStore(tenant)) throw new Error("This website doesn't take online orders. Please contact the store.");
  const rateLimitKey = `${tenant?.id || "default"}:${verifiedUserId || ip}`;
  const rateCheck = await checkRateLimit("checkout", rateLimitKey);
  if (!rateCheck.allowed) {
    throw new Error("Too many checkout attempts. Please try again in a few minutes.");
  }

  const paymentSettings = await getPaymentSettings();
  const methodEnabled =
    input.paymentMethod === "bank_transfer"
      ? paymentSettings.bankTransfer.enabled
      : paymentSettings[input.paymentMethod].enabled;
  if (!methodEnabled) throw new Error("The selected payment method is not available.");

  const [shipping, general] = await Promise.all([getShippingSettings(), getGeneralSettings()]);

  const db = adminDb();
  const orderNumber = `ORD-${Date.now().toString(36).toUpperCase()}`;

  const ordersCol = await tenantCollection(COLLECTION);
  const productsCol = await tenantCollection("products");

  const rawKey = typeof input.idempotencyKey === "string" ? input.idempotencyKey.trim() : "";
  // Used as a document id: only accept the random-token shape the checkout page sends.
  const idempotencyKey = /^[A-Za-z0-9_-]{8,128}$/.test(rawKey) ? rawKey : undefined;
  const idempotencyCol = await tenantCollection("idempotencyKeys");
  const idempotencyRef = idempotencyKey ? idempotencyCol.doc(idempotencyKey) : null;

  const result = await db.runTransaction(async (tx) => {
    if (idempotencyRef) {
      const idempotencyDoc = await tx.get(idempotencyRef);
      if (idempotencyDoc.exists) {
        const data = idempotencyDoc.data();
        if (data?.orderId && data?.orderNumber) {
          return { orderId: data.orderId as string, orderNumber: data.orderNumber as string };
        }
      }
    }

    const productRefs = items.map((i) => productsCol.doc(i.productId));
    const variantRefs = items.map((item, idx) =>
      item.variantId ? productRefs[idx].collection("variants").doc(item.variantId) : null
    );

    const [productDocs, variantDocs] = await Promise.all([
      Promise.all(productRefs.map((ref) => tx.get(ref))),
      Promise.all(variantRefs.map((ref) => (ref ? tx.get(ref) : Promise.resolve(null)))),
    ]);

    const orderItems: OrderItem[] = [];
    const stockUpdates: { ref: FirebaseFirestore.DocumentReference; newStock: number }[] = [];
    let subtotal = 0;

    for (let idx = 0; idx < items.length; idx++) {
      const reqItem = items[idx];
      if (!Number.isInteger(reqItem.quantity) || reqItem.quantity < 1) {
        throw new Error("Item quantity must be a positive whole number.");
      }
      const doc = productDocs[idx];
      if (!doc.exists) throw new Error("One of the items in your cart is no longer available.");
      const product = doc.data()!;
      if (product.isDeleted || product.status !== "active") {
        throw new Error(`"${product.name}" is no longer available.`);
      }

      let unitPrice: number = product.price;
      let availableStock: number = product.stock;
      let stockRef = productRefs[idx];

      const variantDoc = variantDocs[idx];
      if (reqItem.variantId) {
        if (!variantDoc || !variantDoc.exists) {
          throw new Error(`"${product.name}"'s selected option is no longer available.`);
        }
        const variant = variantDoc.data()!;
        unitPrice = variant.price ?? product.price;
        availableStock = variant.stock;
        stockRef = variantDoc.ref;
      }

      if (product.trackInventory && availableStock < reqItem.quantity) {
        throw new Error(`Only ${availableStock} of "${product.name}" left in stock.`);
      }

      const lineTotal = Math.round(unitPrice * reqItem.quantity * 100) / 100;
      subtotal += lineTotal;

      orderItems.push({
        productId: reqItem.productId,
        variantId: reqItem.variantId,
        name: product.name,
        image: product.images?.[0],
        sku: product.sku,
        unitPrice,
        quantity: reqItem.quantity,
        lineTotal,
      });

      if (product.trackInventory) {
        stockUpdates.push({ ref: stockRef, newStock: availableStock - reqItem.quantity });
      }
    }

    const totals = computeOrderTotals({
      subtotal,
      shippingFlatRate: shipping.flatRate,
      freeShippingThreshold: shipping.freeShippingThreshold,
      taxRatePercent: general.taxRatePercent,
      taxInclusive: general.taxInclusive,
    });

    const orderRef = ordersCol.doc();
    const now = Date.now();

    stockUpdates.forEach(({ ref, newStock }) => tx.update(ref, { stock: newStock }));
    tx.set(orderRef, {
      ...stripUndefined({
        orderNumber,
        userId: verifiedUserId,
        guestEmail: (input.guestEmail || "").trim(),
        guestName: input.guestName.trim(),
        items: orderItems,
        subtotal: totals.subtotal,
        shippingCost: totals.shippingCost,
        tax: totals.tax,
        total: totals.total,
        shippingAddress: {
          ...input.shippingAddress,
          // Only the two known values are stored (client input is never trusted as-is).
          addressType: input.shippingAddress.addressType === "office" ? "office" : input.shippingAddress.addressType === "home" ? "home" : undefined,
        },
        paymentMethod: input.paymentMethod,
        paymentStatus: input.paymentMethod === "cod" ? "unpaid" : "proof_submitted",
        paymentTransactionRef: input.paymentTransactionRef || undefined,
        orderStatus: "pending",
        statusHistory: [{ status: "pending", at: now }],
        // Layer 3 — delivery confirmation token (sent via WhatsApp on dispatch).
        deliveryConfirmToken: randomUUID(),
        // Updated with the real outcome once the background send finishes (see below).
        notificationDelivery: {
          confirmationEmail: isValidEmail(input.guestEmail)
            ? { status: "pending", message: "Sending the confirmation email…", at: now }
            : { status: "no_recipient", message: "Not sent - the customer didn't give a valid email address.", at: now },
        },
      }),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (idempotencyRef) {
      tx.set(idempotencyRef, {
        orderId: orderRef.id,
        orderNumber,
        createdAt: serverTimestamp(),
      });
    }

    return { orderId: orderRef.id, orderNumber };
  });

  // Post-order work runs AFTER the response is sent (waitUntil), from the order exactly as
  // saved: COD verification (advisory only - never confirms/rejects by itself) plus the
  // confirmation email/WhatsApp. Keeping it off the response path is what keeps checkout
  // well inside the serverless time limit - when the response itself ran past it, the
  // platform cut the stream mid-way and the customer saw an error right after "Thank you".
  // Refs/settings are resolved here, inside the request's tenant scope. If verification
  // fails, the admin order page evaluates it lazily.
  try {
    const verificationsCol = requiresCodVerification(input.paymentMethod)
      ? await tenantCollection("orderVerifications")
      : null;
    const orderRef = ordersCol.doc(result.orderId);
    // Started here (tenant scope needs the request), awaited in the background below.
    const brandPromise = Promise.all([
      getEmailSettings(),
      getActiveTheme(),
      getActiveThemeConfig(),
      getEmailTemplatesSettings(),
      getNotificationsSettings(),
    ]).catch((err) => {
      console.error("[order-email] could not load store branding", err);
      return null;
    });
    waitUntil(
      (async () => {
        const order = docData<Order>(await orderRef.get());
        if (!order) return;
        const { sendOrderConfirmationEmail } = await import("@/lib/notifications/email-service");
        const { sendWhatsAppNotification } = await import("@/lib/notifications/whatsapp-service");
        await Promise.allSettled([
          verificationsCol
            ? runOrderVerification(order, { ordersCol, verificationsCol }).catch((err) =>
                console.error(`[order-verification] failed for order ${result.orderId}`, err)
              )
            : null,
          brandPromise
            .then((branding) => {
              const [emailSettings, legacyTheme, themeConfig, templates, notifications] = branding ?? [];
              return sendOrderConfirmationEmail(order, {
                currency: general,
                // Both switches must be on: Settings -> Notifications -> Email, and
                // Settings -> Email Templates -> Order Confirmation. Defaults are on.
                enabled: notifications?.email.enabled !== false && templates?.orderConfirmation.enabled !== false,
                subjectTemplate: templates?.orderConfirmation.subject,
                brand: {
                  storeName: general.storeName || emailSettings?.fromName || "Our Store",
                  // Logos come from the Theme Customizer (the single source of truth); the legacy
                  // themes doc is only a fallback.
                  logoUrl:
                    themeConfig?.logos?.logoLight || themeConfig?.logos?.logoDark ||
                    legacyTheme?.logos?.logoLight || legacyTheme?.logos?.logoDark || undefined,
                  // Unchanged on purpose (keeps today's email colour) - see PLATFORM_AUDIT_PROGRESS.md.
                  primaryColor: legacyTheme?.colors?.primary,
                  replyTo: [emailSettings?.supportEmail, emailSettings?.fromEmail, general.storeEmail].find((e) => isValidEmail(e)),
                },
              });
            })
            .then((res) =>
              orderRef.update({
                "notificationDelivery.confirmationEmail": { status: res.status, message: res.message, at: Date.now() },
              })
            ),
          brandPromise
            .then((branding) => sendWhatsAppNotification("ORDER_PLACED", order, general, null, { enabled: branding?.[4]?.whatsapp.enabled === true }))
            .then((res) =>
              orderRef.update({
                "notificationDelivery.confirmationWhatsApp": { status: res.status, message: res.message, at: Date.now() },
              })
            ),
        ]);
      })().catch((err) => console.error("[Order Notification Trigger Error]:", err))
    );
  } catch (err) {
    console.error("[Order post-processing] could not schedule", err);
  }

  return result;
}

/**
 * Computed entirely via Firestore's native count()/sum() aggregation queries instead
 * of transferring and reducing every order document - each of the three numbers below
 * is the exact same value the old full-scan-then-reduce implementation produced
 * (totalOrders = count of all order docs, totalRevenue = sum of `total` where
 * paymentStatus=="paid", pendingOrders = count where orderStatus=="pending"), just
 * computed server-side instead of document-by-document in memory.
 */
async function getOrderStatsUncached(): Promise<{
  totalOrders: number;
  totalRevenue: number;
  pendingOrders: number;
}> {
  const col = await tenantCollection(COLLECTION);
  const [totalSnap, revenueSnap, pendingSnap] = await Promise.all([
    col.count().get(),
    col
      .where("paymentStatus", "==", "paid")
      .aggregate({ totalRevenue: AggregateField.sum("total") })
      .get(),
    col.where("orderStatus", "==", "pending").count().get(),
  ]);
  return {
    totalOrders: totalSnap.data().count,
    totalRevenue: revenueSnap.data().totalRevenue,
    pendingOrders: pendingSnap.data().count,
  };
}

export interface TopSellingProduct {
  productId: string;
  name: string;
  quantitySold: number;
  revenue: number;
}

/**
 * Firestore aggregation queries (count()/sum()/average()) have no "group by" -
 * they can only reduce a whole query result to a single scalar, not a per-product
 * breakdown - so a per-product tally still requires reading order documents (unlike
 * getOrderStats above, which was converted to pure aggregation). `.select()` limits
 * each transferred document to only the two fields actually read below
 * (orderStatus, items), cutting payload/deserialization cost without changing which
 * orders are read or how they're reduced - a genuine per-product rollup would need a
 * denormalized aggregate doc, which is a schema change out of this phase's scope.
 */
/** How many of the newest orders "Top Selling Products" looks at (it used to read every order ever). */
export const TOP_SELLING_SCAN_ORDERS = 300;

async function getTopSellingProductsUncached(limit = 5): Promise<TopSellingProduct[]> {
  const col = await tenantCollection(COLLECTION);
  // Single-field order on createdAt - no composite index needed.
  const snap = await col.orderBy("createdAt", "desc").limit(TOP_SELLING_SCAN_ORDERS).select("orderStatus", "items").get();
  const byProduct = new Map<string, TopSellingProduct>();

  snap.docs.forEach((doc) => {
    const order = docData<Order>(doc);
    if (!order || order.orderStatus === "cancelled") return;
    order.items.forEach((item) => {
      const existing = byProduct.get(item.productId);
      if (existing) {
        existing.quantitySold += item.quantity;
        existing.revenue += item.lineTotal;
      } else {
        byProduct.set(item.productId, {
          productId: item.productId,
          name: item.name,
          quantitySold: item.quantity,
          revenue: item.lineTotal,
        });
      }
    });
  });

  return Array.from(byProduct.values())
    .sort((a, b) => b.quantitySold - a.quantitySold)
    .slice(0, limit);
}

export interface RevenueTrendPoint {
  date: string;
  revenue: number;
}

async function getRevenueTrendUncached(days = 14): Promise<RevenueTrendPoint[]> {
  const since = Date.now() - days * 24 * 60 * 60 * 1000;
  const col = await tenantCollection(COLLECTION);
  const snap = await col
    .where("paymentStatus", "==", "paid")
    // createdAt is stored as a Firestore Timestamp - comparing it to a number matched nothing.
    .where("createdAt", ">=", Timestamp.fromMillis(since))
    .orderBy("createdAt", "desc")
    .select("createdAt", "total")
    .get();


  const byDay = new Map<string, number>();
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.now() - (days - 1 - i) * 24 * 60 * 60 * 1000);
    byDay.set(d.toISOString().slice(0, 10), 0);
  }

  snap.docs.forEach((doc) => {
    const order = docData<Order>(doc);
    if (!order?.createdAt) return;
    const key = new Date(order.createdAt).toISOString().slice(0, 10);
    if (byDay.has(key)) byDay.set(key, (byDay.get(key) ?? 0) + order.total);
  });

  return Array.from(byDay.entries()).map(([date, revenue]) => ({ date, revenue }));
}

// Dashboard / analytics reads: cached per store on admin pages, cleared by any order write.
export const getOrderStats = adminCached("getOrderStats", getOrderStatsUncached);
export const getTopSellingProducts = adminCached("getTopSellingProducts", getTopSellingProductsUncached);
export const getRevenueTrend = adminCached("getRevenueTrend", getRevenueTrendUncached);

/* ── Orders board (Kanban) ─────────────────────────────────────────────────────────── */

/** Columns of the Orders board, left to right (the normal fulfilment path + cancelled). */
export const ORDER_BOARD_STATUSES = ["pending", "confirmed", "processing", "packed", "shipped", "delivered", "cancelled"] as const satisfies readonly OrderStatus[];

/** Finished columns only show their most recent orders; open work shows more. */
const BOARD_LIMIT: Partial<Record<OrderStatus, number>> = { delivered: 10, cancelled: 10 };
const BOARD_DEFAULT_LIMIT = 20;

export interface OrderBoardCard {
  id: string;
  orderNumber: string;
  customerName: string;
  phone?: string;
  city?: string;
  total: number;
  itemCount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  createdAt?: number;
}

export interface OrderBoardColumn {
  status: OrderStatus;
  /** All orders in this status (the column shows only the latest `cards`). */
  total: number;
  cards: OrderBoardCard[];
}

function toBoardCard(o: Order): OrderBoardCard {
  return {
    id: o.id,
    orderNumber: o.orderNumber,
    customerName: o.guestName || o.shippingAddress?.fullName || "Customer",
    phone: o.shippingAddress?.phone || undefined,
    city: o.shippingAddress?.city || undefined,
    total: Number(o.total) || 0,
    itemCount: (o.items ?? []).reduce((n, i) => n + (Number(i.quantity) || 0), 0),
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    orderStatus: o.orderStatus,
    createdAt: typeof o.createdAt === "number" ? o.createdAt : undefined,
  };
}

/**
 * The Orders board: the latest orders of each status (orderStatus + createdAt index) plus a
 * count per status (1 read per 1000 orders). Cached for the Store Admin like the other admin
 * reads and cleared by any order write, so moving a card or a new checkout shows fresh data.
 */
export const getOrdersBoard = adminCached("ordersBoard", async (): Promise<OrderBoardColumn[]> => {
  const col = await tenantCollection(COLLECTION);
  return Promise.all(
    ORDER_BOARD_STATUSES.map(async (status) => {
      const limit = BOARD_LIMIT[status] ?? BOARD_DEFAULT_LIMIT;
      const [snap, count] = await Promise.all([
        col.where("orderStatus", "==", status).orderBy("createdAt", "desc").limit(limit).get(),
        col.where("orderStatus", "==", status).count().get(),
      ]);
      const cards = snap.docs
        .map((d) => docData<Order>(d))
        .filter((o): o is Order => o !== null)
        .map(toBoardCard);
      return { status, total: count.data().count, cards };
    })
  );
});
