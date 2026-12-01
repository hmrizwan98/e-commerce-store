/**
 * HHC Dropshipping - pure data helpers (no network, no Firestore): defensive parsing of HHC API
 * responses, supplier HTML sanitising, pricing, and mapping an HHC product to this platform's
 * product input. Everything from HHC is untrusted third-party data.
 * API reference: https://member.hhcdropshipping.com/en/public-api (spec: api.hhcdropshipping.com/docs/dropshipper/dropshipper.yaml)
 */
import type { ProductFormInput, ProductVariantInput } from "@/app/(admin)/admin/(protected)/products/actions";
import type { ProductAttribute } from "@/types/product";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number | undefined => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
};
const int = (v: unknown) => {
  const n = num(v);
  return n !== undefined && Number.isInteger(n) ? n : undefined;
};
const text = (v: unknown, max = 500): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Only absolute https image links (no data:, javascript:, http:). */
export function safeImageUrl(v: unknown): string | undefined {
  if (typeof v !== "string" || v.length > 2000) return undefined;
  try {
    const u = new URL(v.trim());
    return u.protocol === "https:" && u.hostname ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------------------------
// Parsed shapes
// ---------------------------------------------------------------------------------------------

export interface HhcVariation {
  id: number;
  name: string;
  /** HHC's wholesale price for this variation (what the store pays). */
  wholesalePrice: number;
  quantity: number;
  sku: string;
  image?: string;
  attributes: { name: string; value: string }[];
}

export interface HhcProduct {
  id: number;
  slug: string;
  name: string;
  descriptionHtml: string;
  type: "simple" | "variable";
  wholesalePrice: number;
  suggestedPrice?: number;
  quantity: number;
  stockStatus: string;
  weight?: number;
  sku: string;
  thumbnail?: string;
  gallery: string[];
  supplierName: string;
  supplierCity: string;
  pdr?: number;
  categories: { id?: number; name: string }[];
  variations: HhcVariation[];
}

export interface HhcCategory {
  id: number;
  name: string;
  children: { id: number; name: string }[];
}

export interface HhcPage<T> {
  items: T[];
  page: number;
  total: number;
  perPage: number;
}

function parseVariation(v: unknown): HhcVariation | null {
  if (!isRec(v)) return null;
  const id = int(v.id);
  if (id === undefined) return null;
  if (v.status !== undefined && num(v.status) === 0) return null; // disabled variation
  const attrs = Array.isArray(v.attribute_values) ? v.attribute_values : [];
  return {
    id,
    name: text(v.name, 200),
    wholesalePrice: num(v.sale_price) ?? num(v.wholesalePrice) ?? num(v.price) ?? 0,
    quantity: Math.max(0, int(v.quantity) ?? 0),
    sku: text(v.sku, 100),
    image: safeImageUrl(v.product_thumbnail),
    attributes: attrs
      .filter(isRec)
      .map((a) => ({ name: text(a.attribute_name, 60), value: text(a.attribute_value, 100) }))
      .filter((a) => a.name && a.value),
  };
}

/** One product from either the list endpoint or the detail-by-slug endpoint. */
export function parseHhcProduct(raw: unknown): HhcProduct | null {
  const v = isRec(raw) && isRec(raw.data) && raw.id === undefined ? raw.data : raw;
  if (!isRec(v)) return null;
  const id = int(v.id);
  const name = text(v.name, 200);
  if (id === undefined || !name) return null;
  const store = isRec(v.store) ? v.store : {};
  const gallery = (Array.isArray(v.product_galleries) ? v.product_galleries : [])
    .map((g) => safeImageUrl(isRec(g) ? g.url ?? g.image ?? g.path : g))
    .filter((u): u is string => Boolean(u));
  const variations = (Array.isArray(v.variations) ? v.variations : []).map(parseVariation).filter((x): x is HhcVariation => x !== null);
  return {
    id,
    slug: text(v.slug, 200),
    name,
    descriptionHtml: typeof v.description === "string" ? v.description.slice(0, 50_000) : "",
    type: v.type === "variable" && variations.length ? "variable" : "simple",
    wholesalePrice: num(v.wholesalePrice) ?? num(v.price) ?? 0,
    suggestedPrice: num(v.salePrice),
    quantity: Math.max(0, int(v.quantity) ?? 0),
    stockStatus: text(v.stock_status_name, 60),
    weight: num(v.weight),
    sku: text(v.sku, 100),
    thumbnail: safeImageUrl(v.product_thumbnail),
    gallery,
    supplierName: text(v.store_name, 120) || text(store.storeName, 120),
    supplierCity: text(v.store_city, 80) || text(store.city_name, 80),
    pdr: num(v.pdr),
    categories: (Array.isArray(v.categories) ? v.categories : [])
      .filter(isRec)
      .map((c) => ({ id: int(c.id), name: text(c.name, 100) }))
      .filter((c) => c.name),
    variations,
  };
}

export function parseHhcProductPage(raw: unknown): HhcPage<HhcProduct> {
  const r = isRec(raw) ? raw : {};
  const list = Array.isArray(r.data) ? r.data : [];
  return {
    items: list.map(parseHhcProduct).filter((p): p is HhcProduct => p !== null),
    page: int(r.current_page) ?? 1,
    total: int(r.total) ?? list.length,
    perPage: int(r.per_page) ?? list.length,
  };
}

export function parseHhcCategories(raw: unknown): HhcCategory[] {
  const r = isRec(raw) ? raw : {};
  const list = Array.isArray(r.data) ? r.data : Array.isArray(raw) ? raw : [];
  return list
    .filter(isRec)
    .map((c) => ({
      id: int(c.id) ?? -1,
      name: text(c.name, 100),
      status: int(c.status),
      // HHC's spec names it `subCategories`; older/other responses used `subcategories` / `children`.
      children: (Array.isArray(c.subCategories) ? c.subCategories : Array.isArray(c.subcategories) ? c.subcategories : Array.isArray(c.children) ? c.children : [])
        .filter(isRec)
        .map((s) => ({ id: int(s.id) ?? -1, name: text(s.name, 100) }))
        .filter((s) => s.id >= 0 && s.name),
    }))
    .filter((c) => c.id >= 0 && c.name && c.status !== 0)
    .map(({ status: _status, ...c }) => c);
}

export type HhcSupplier = {
  id: number;
  name: string;
  city: string;
  productCount?: number;
  /** Delivery rate %, as HHC reports it. */
  deliveryRate?: number;
  /** Cancellation rate %. */
  cancelRate?: number;
};

export function parseHhcSuppliers(raw: unknown): HhcPage<HhcSupplier> {
  const r = isRec(raw) ? raw : {};
  const list = Array.isArray(r.data) ? r.data : Array.isArray(raw) ? raw : [];
  const items = list
    .filter(isRec)
    .map((s) => {
      const out: HhcSupplier = { id: int(s.id) ?? -1, name: text(s.storeName, 120) || text(s.store_name, 120), city: text(s.city_name, 80) };
      const count = int(s.products_count);
      const sdr = num(s.sdr);
      const scr = num(s.scr);
      if (count !== undefined) out.productCount = count;
      if (sdr !== undefined) out.deliveryRate = sdr;
      if (scr !== undefined) out.cancelRate = scr;
      return out;
    })
    .filter((s) => s.id > 0 && s.name);
  return { items, page: int(r.current_page) ?? 1, total: int(r.total) ?? items.length, perPage: int(r.per_page) ?? items.length };
}

// ---------------------------------------------------------------------------------------------
// Supplier HTML -> safe HTML (product descriptions are rendered as HTML on the storefront)
// ---------------------------------------------------------------------------------------------

const ALLOWED_TAGS = new Set(["p", "br", "ul", "ol", "li", "strong", "b", "em", "i", "u", "h3", "h4", "h5", "blockquote"]);
const VOID_TAGS = new Set(["br"]);

/**
 * Allow-list sanitiser: keeps simple formatting tags WITHOUT any attributes, removes scripts,
 * styles, iframes, comments, event handlers, links and everything else; stray "<" / ">" in text
 * are escaped. Output is safe to render with dangerouslySetInnerHTML.
 */
export function sanitizeSupplierHtml(html: string): string {
  if (!html) return "";
  const withoutBlocks = html
    // Supplier editors often join every word with non-breaking spaces, so the text can't wrap
    // and overflows the page on phones. Normal spaces wrap; nothing visible changes otherwise.
    .replace(/&nbsp;|&#160;|&#xa0;|\u00a0|\u202f/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|iframe|object|embed|svg|math|noscript|template|textarea|select|form)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<(script|style|iframe|object|embed|svg|math|noscript|template)\b[^>]*>/gi, "");
  const out = withoutBlocks
    .split(/(<[^>]*>)/g)
    .map((part) => {
      const m = /^<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>$/.exec(part);
      if (m) {
        const [, close, rawTag] = m;
        const tag = rawTag.toLowerCase();
        const mapped = tag === "h1" || tag === "h2" ? "h3" : tag === "div" ? "p" : tag;
        if (!ALLOWED_TAGS.has(mapped)) return " ";
        if (VOID_TAGS.has(mapped)) return close ? "" : "<br>";
        return `<${close}${mapped}>`;
      }
      return part.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    })
    .join("");
  return out
    .replace(/<p>\s*<\/p>/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim()
    .slice(0, 20_000);
}

// ---------------------------------------------------------------------------------------------
// Pricing
// ---------------------------------------------------------------------------------------------

export type MarkupType = "percent" | "fixed";
export interface PricingRule {
  type: MarkupType;
  value: number;
}

/**
 * Rough per-order HHC cost on top of the wholesale price, for the "too low" warning only:
 * courier ~Rs.152 (Trax local 1 kg incl. fuel + GST) + fulfilment Rs.80-100 (HHC tariff 2025).
 * HHC's checkout preview is the real figure (orders below HHC's total are refused).
 */
export const HHC_ESTIMATED_ORDER_COST = 250;

export function validatePricingRule(rule: PricingRule): string | null {
  if (!rule || (rule.type !== "percent" && rule.type !== "fixed")) return "Choose a markup type.";
  if (!Number.isFinite(rule.value) || rule.value < 0) return "Markup can't be negative.";
  if (rule.type === "percent" && rule.value > 1000) return "Markup percent is too high.";
  if (rule.type === "fixed" && rule.value > 1_000_000) return "Markup amount is too high.";
  return null;
}

/** Selling price = wholesale + markup, rounded UP to the next Rs.10. */
export function sellingPrice(wholesale: number, rule: PricingRule): number {
  const base = Math.max(0, wholesale);
  const raw = rule.type === "percent" ? base * (1 + rule.value / 100) : base + rule.value;
  return Math.ceil(raw / 10) * 10;
}

/** Warning text when a price likely won't cover HHC's charges (null when it looks fine). */
export function lowPriceWarning(price: number, wholesale: number): string | null {
  const floor = wholesale + HHC_ESTIMATED_ORDER_COST;
  return price < floor
    ? `Rs.${price} may not cover HHC's charges (wholesale Rs.${wholesale} + about Rs.${HHC_ESTIMATED_ORDER_COST} delivery & fulfilment). HHC refuses orders sold at a loss.`
    : null;
}

// ---------------------------------------------------------------------------------------------
// HHC product -> this platform's product
// ---------------------------------------------------------------------------------------------

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_]+/g, "-")
      .replace(/-+/g, "-")
      .slice(0, 80)
      .replace(/^-|-$/g, "") || "product"
  );
}

/** Stable key for a variant's option combination ("Color=Red|Size=M"), used to map our variants to HHC variation ids. */
export function selectionKey(selections: Record<string, string>): string {
  return Object.keys(selections)
    .sort()
    .map((k) => `${k}=${selections[k]}`)
    .join("|");
}

/** Server-only supplier link stored next to (not inside) the product - see hhc-import.ts. */
export interface SupplierLink {
  provider: "hhc";
  productId: string; // our product id
  hhcProductId: number;
  hhcSlug: string;
  hhcType: "simple" | "variable";
  wholesalePrice: number;
  suggestedPrice?: number;
  /** selectionKey(variant.attributeSelections) -> HHC variation id, wholesale price and SKU. */
  variations: Record<string, { id: number; wholesalePrice: number; sku?: string }>;
  pricing: PricingRule;
  /** HHC wholesale price(s) our current selling price was calculated from (sync flags changes). */
  pricedAtWholesale?: number;
  /** HHC availability seen by the last sync (false = gone from HHC / disabled). */
  available?: boolean;
  /** Set by sync when HHC's cost differs from pricedAtWholesale - admin decides to reprice. */
  costChange?: { from: number; to: number; detectedAt: number } | null;
  supplierName: string;
  supplierCity: string;
  importedAt: number;
  importedBy: string;
  lastSyncedAt: number;
}

export interface MappedImport {
  input: ProductFormInput;
  link: Omit<SupplierLink, "productId" | "importedAt" | "importedBy" | "lastSyncedAt">;
  warnings: string[];
}

export function mapHhcProduct(p: HhcProduct, rule: PricingRule, opts: { slug: string; status: "draft" | "active" }): MappedImport {
  const images = Array.from(new Set([p.thumbnail, ...p.gallery].filter((u): u is string => Boolean(u)))).slice(0, 10);
  const warnings: string[] = [];
  if (!images.length) warnings.push("HHC has no image for this product.");

  const variationLinks: SupplierLink["variations"] = {};
  const variants: ProductVariantInput[] = [];
  const attrValues = new Map<string, string[]>();

  if (p.type === "variable") {
    for (const v of p.variations) {
      if (!v.attributes.length) continue;
      const selections: Record<string, string> = {};
      for (const a of v.attributes) {
        selections[a.name] = a.value;
        const vals = attrValues.get(a.name) ?? [];
        if (!vals.includes(a.value)) vals.push(a.value);
        attrValues.set(a.name, vals);
      }
      const key = selectionKey(selections);
      if (variationLinks[key]) continue; // duplicate option combination - keep the first
      variationLinks[key] = { id: v.id, wholesalePrice: v.wholesalePrice, ...(v.sku ? { sku: v.sku } : {}) };
      variants.push({
        attributeSelections: selections,
        price: sellingPrice(v.wholesalePrice, rule),
        stock: v.quantity,
        ...(v.image ? { image: v.image } : {}),
        ...(v.sku ? { sku: v.sku.slice(0, 60) } : {}),
        isDefault: variants.length === 0,
      });
    }
  }

  const hasVariants = variants.length > 0;
  const attributes: ProductAttribute[] = Array.from(attrValues.entries()).map(([name, values], i) => ({
    id: `hhc-attr-${i + 1}`,
    name,
    type: "text",
    values,
  }));
  const price = hasVariants ? Math.min(...variants.map((v) => v.price ?? Infinity)) : sellingPrice(p.wholesalePrice, rule);
  const stock = hasVariants ? variants.reduce((s, v) => s + v.stock, 0) : p.quantity;
  const minWholesale = hasVariants ? Math.min(...Object.values(variationLinks).map((v) => v.wholesalePrice)) : p.wholesalePrice;
  const warn = lowPriceWarning(price, minWholesale);
  if (warn) warnings.push(warn);
  if (stock <= 0) warnings.push("HHC shows this product out of stock.");

  const description = sanitizeSupplierHtml(p.descriptionHtml);
  const plain = description.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

  return {
    input: {
      name: p.name,
      slug: opts.slug,
      description,
      shortDescription: plain.slice(0, 160) || undefined,
      categoryIds: [],
      tags: [],
      images,
      status: opts.status,
      price,
      stock,
      trackInventory: true,
      attributes,
      hasVariants,
      variants,
    },
    link: {
      provider: "hhc",
      hhcProductId: p.id,
      hhcSlug: p.slug,
      hhcType: hasVariants ? "variable" : "simple",
      wholesalePrice: p.wholesalePrice,
      ...(p.suggestedPrice !== undefined ? { suggestedPrice: p.suggestedPrice } : {}),
      variations: variationLinks,
      pricing: rule,
      pricedAtWholesale: minWholesale,
      available: true,
      costChange: null,
      supplierName: p.supplierName,
      supplierCity: p.supplierCity,
    },
    warnings,
  };
}

// ---------------------------------------------------------------------------------------------
// Orders, cities, business profiles, RCP (Phase 3/4)
// ---------------------------------------------------------------------------------------------

export interface HhcCity {
  id: string; // "courierID-cityID", passed as destination_city
  name: string; // "Lahore-Trax"
}

export function parseCourierCities(raw: unknown): HhcCity[] {
  const list = Array.isArray(raw) ? raw : isRec(raw) && Array.isArray(raw.data) ? raw.data : [];
  const seen = new Set<string>();
  return list
    .filter(isRec)
    .map((c) => ({ id: text(c.id, 30), name: text(c.cityName ?? c.city_name ?? c.name, 120) }))
    .filter((c) => /^\d+-\d+$/.test(c.id) && c.name && !seen.has(c.id) && Boolean(seen.add(c.id)))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface HhcBusinessProfile {
  id: number;
  name: string;
  isDefault: boolean;
  isVerified: boolean;
}

export function parseBusinessProfiles(raw: unknown): HhcBusinessProfile[] {
  const r = isRec(raw) ? raw : {};
  const list = Array.isArray(r.data) ? r.data : Array.isArray(raw) ? raw : [];
  return list
    .filter(isRec)
    .map((b) => ({ id: int(b.id) ?? -1, name: text(b.bpName ?? b.name, 120), isDefault: b.bpDefault === true, isVerified: b.isVerified === true }))
    .filter((b) => b.id > 0);
}

/** HHC's checkout preview. `total` is what HHC charges the store; the shape is loosely documented. */
export interface HhcCheckoutPreview {
  total: number | null;
  figures: { label: string; value: number }[];
}

export function parseCheckoutPreview(raw: unknown): HhcCheckoutPreview {
  const r = isRec(raw) && isRec(raw.data) && raw.total === undefined ? raw.data : isRec(raw) ? raw : {};
  const t = isRec(r.total) ? r.total : {};
  const figures: { label: string; value: number }[] = [];
  for (const [k, v] of Object.entries(t)) {
    const n = num(v);
    if (n !== undefined && figures.length < 12) figures.push({ label: k.replace(/_/g, " "), value: n });
  }
  const total =
    num(t.grand_total) ?? num(t.grandTotal) ?? num(t.total) ?? num(t.order_total) ?? num(t.net_total) ?? (num(r.total) ?? null);
  return { total, figures };
}

export interface HhcOrderStatus {
  id: number;
  orderStatus: string;
  shipmentStatus: string;
  trackingNo: string;
  courier: string;
  profit?: number;
  total?: number;
  sellPrice?: number;
  latestNote: string;
}

export function parseOrderStatus(raw: unknown): HhcOrderStatus | null {
  const v = isRec(raw) && isRec(raw.data) && raw.id === undefined ? raw.data : raw;
  if (!isRec(v)) return null;
  const id = int(v.id);
  if (id === undefined) return null;
  return {
    id,
    orderStatus: text(v.order_status_name ?? v.order_status, 60),
    shipmentStatus: text(v.shipment_status_name ?? v.shipmentStatus, 60),
    trackingNo: text(v.tracking_no, 60),
    courier: text(v.courier_name, 60),
    profit: num(v.profit),
    total: num(v.total),
    sellPrice: num(v.sellPrice),
    latestNote: text(v.latest_shipment_history, 300),
  };
}

export function parseOrderStatusPage(raw: unknown): HhcPage<HhcOrderStatus> {
  const r = isRec(raw) ? raw : {};
  const list = Array.isArray(r.data) ? r.data : [];
  return {
    items: list.map(parseOrderStatus).filter((o): o is HhcOrderStatus => o !== null),
    page: int(r.current_page) ?? 1,
    total: int(r.total) ?? list.length,
    perPage: int(r.per_page) ?? list.length,
  };
}

export interface HhcRcpOrder {
  id: number;
  customerName: string;
  customerPhone: string;
  address: string;
  trackingNo: string;
  courier: string;
  reason: string;
  status: string;
  createdAt: string;
  products: string[];
}

export function parseRcpOrders(raw: unknown): HhcRcpOrder[] {
  const r = isRec(raw) ? raw : {};
  const list = Array.isArray(r.data) ? r.data : [];
  return list
    .filter(isRec)
    .map((o) => ({
      id: int(o.id) ?? -1,
      customerName: text(o.consignee_name, 120),
      customerPhone: text(o.consignee_phone, 30),
      address: text(o.consignee_address, 300),
      trackingNo: text(o.tracking_no, 60),
      courier: text(isRec(o.courier) ? o.courier.name ?? o.courier.courier_name : o.courier, 60),
      reason: text(o.rcpReason ?? (isRec(o.rcp_detail) ? o.rcp_detail.reason : ""), 300),
      status: text(isRec(o.order_status) ? o.order_status.name : o.order_status, 60),
      createdAt: text(o.created_at, 40),
      products: (Array.isArray(o.order_products) ? o.order_products : [])
        .filter(isRec)
        .map((p) => `${text(p.name ?? (isRec(p.product) ? p.product.name : ""), 120)}${int(p.quantity) ? ` x${int(p.quantity)}` : ""}`)
        .filter((x) => x.trim()),
    }))
    .filter((o) => o.id > 0);
}

/** One line of an HHC order. */
export interface HhcOrderLine {
  product_id: number;
  variation_id?: number;
  quantity: number;
}

export interface HhcOrderChoices {
  destinationCity: string;
  bpId: number;
  shipmentType: 1 | 2;
  paymentMethod: "cod" | "ap";
  sellPrice: number;
  fullName: string;
  phone: string;
  address: string;
}

/** Pakistani mobile/landline in any common format -> digits as HHC expects (03xxxxxxxxx). */
export function normalizePkPhone(phone: string): string | null {
  let d = String(phone ?? "").replace(/[^\d+]/g, "");
  if (d.startsWith("+92")) d = "0" + d.slice(3);
  else if (d.startsWith("0092")) d = "0" + d.slice(4);
  else if (d.startsWith("92") && d.length === 12) d = "0" + d.slice(2);
  d = d.replace(/\D/g, "");
  return /^0\d{9,10}$/.test(d) ? d : null;
}

/** Validates the admin's choices and builds HHC's PlaceOrderRequest body (or returns errors). */
export function buildHhcOrderPayload(lines: HhcOrderLine[], c: HhcOrderChoices): { ok: true; body: Record<string, unknown> } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!lines.length) errors.push("No HHC products in this order.");
  for (const l of lines) {
    if (!Number.isInteger(l.product_id) || l.product_id <= 0) errors.push("An item has no HHC product.");
    if (!Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > 999) errors.push("An item has an invalid quantity.");
    if (l.variation_id !== undefined && (!Number.isInteger(l.variation_id) || l.variation_id <= 0)) errors.push("Choose the HHC option (size/colour) for every item.");
  }
  if (!/^\d+-\d+$/.test(c.destinationCity ?? "")) errors.push("Choose the customer's city from HHC's list.");
  if (!Number.isInteger(c.bpId) || c.bpId <= 0) errors.push("Choose your HHC business profile.");
  if (c.shipmentType !== 1 && c.shipmentType !== 2) errors.push("Choose the shipment type.");
  if (c.paymentMethod !== "cod" && c.paymentMethod !== "ap") errors.push("Choose the payment method.");
  const phone = normalizePkPhone(c.phone);
  if (!phone) errors.push("Customer phone number isn't a valid Pakistani number.");
  const fullName = text(c.fullName, 120);
  const address = text(c.address, 500);
  if (fullName.length < 2) errors.push("Customer name is missing.");
  if (address.length < 8) errors.push("Customer address is too short - HHC needs the full address.");
  if (c.paymentMethod === "cod" && (!Number.isFinite(c.sellPrice) || c.sellPrice <= 0)) errors.push("Enter the amount to collect from the customer.");
  if (errors.length) return { ok: false, errors: Array.from(new Set(errors)) };
  return {
    ok: true,
    body: {
      products: lines.map((l) => ({ product_id: l.product_id, ...(l.variation_id ? { variation_id: l.variation_id } : {}), quantity: l.quantity })),
      full_name: fullName,
      address,
      destination_city: c.destinationCity,
      phone,
      bp_id: c.bpId,
      shp_type: c.shipmentType,
      payment_method: c.paymentMethod,
      ...(c.paymentMethod === "cod" ? { sell_price: Math.round(c.sellPrice) } : {}),
    },
  };
}

/** HHC statuses that end the order's journey (no more status syncing needed). */
export function isFinalHhcStatus(s: { orderStatus?: string; shipmentStatus?: string }): boolean {
  const t = `${s.orderStatus ?? ""} ${s.shipmentStatus ?? ""}`.toLowerCase();
  return /\b(delivered|return received|returned to shipper|cancel+ed|completed)\b/.test(t) && !/return in transit/.test(t);
}
