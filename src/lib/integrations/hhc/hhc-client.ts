import "server-only";
import {
  parseBusinessProfiles,
  parseCheckoutPreview,
  parseCourierCities,
  parseHhcCategories,
  parseHhcProduct,
  parseHhcProductPage,
  parseHhcSuppliers,
  parseOrderStatus,
  parseOrderStatusPage,
  parseRcpOrders,
  type HhcBusinessProfile,
  type HhcCategory,
  type HhcCheckoutPreview,
  type HhcCity,
  type HhcOrderStatus,
  type HhcPage,
  type HhcProduct,
  type HhcRcpOrder,
  type HhcSupplier,
} from "./hhc-data";

export type HhcProductSort = "newest" | "price_asc" | "price_desc" | "name";
const HHC_SORTS: Record<HhcProductSort, [string, string]> = {
  newest: ["created_at", "desc"],
  price_asc: ["price", "asc"],
  price_desc: ["price", "desc"],
  name: ["name", "asc"],
};

/**
 * HHC Dropshipping public API client (server-only - the app key never reaches a browser).
 * Every request sends `app-key` and a `User-Agent` (HHC's firewall returns 403 without one).
 * Errors become HhcApiError with a message safe to show an admin (never the key).
 */

export const HHC_API_BASE = "https://api.hhcdropshipping.com/api";

/**
 * Local testing only: HHC_API_BASE_URL may point the client at a mock HHC server on this
 * machine (http://127.0.0.1:<port>/api or http://localhost:<port>/api). Any other value is
 * ignored, so a misconfigured env can never send app keys to a third-party host.
 */
function apiBase(): string {
  const override = process.env.HHC_API_BASE_URL?.trim();
  return override && /^http:\/\/(127\.0\.0\.1|localhost):\d+\/api$/.test(override) ? override : HHC_API_BASE;
}
const USER_AGENT = "Webriiz-Integration/1.0";
const TIMEOUT_MS = 15_000;

export class HhcApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "HhcApiError";
  }
}

/** Injected in tests; defaults to global fetch. */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

function friendlyError(status: number, body: unknown): string {
  const detail =
    body && typeof body === "object" && typeof (body as { error?: unknown }).error === "string"
      ? String((body as { error: string }).error).slice(0, 200)
      : body && typeof body === "object" && typeof (body as { message?: unknown }).message === "string"
        ? String((body as { message: string }).message).slice(0, 200)
        : "";
  if (status === 401 || status === 403) return "HHC rejected the app key (invalid, expired or not allowed for this website).";
  if (status === 404) return "Not found on HHC.";
  if (status === 422) return detail ? `HHC: ${detail}` : "HHC didn't accept the request.";
  if (status === 429) return "Too many requests to HHC - please wait a minute and try again.";
  if (status >= 500) return "HHC is not responding properly right now - please try again later.";
  return detail ? `HHC: ${detail}` : `HHC request failed (${status}).`;
}

export class HhcClient {
  constructor(
    private readonly appKey: string,
    private readonly fetchImpl: FetchLike = (url, init) => fetch(url, init)
  ) {
    if (!appKey) throw new HhcApiError("HHC is not connected for this store.", 0);
  }

  private async request(method: "GET" | "POST", path: string, opts: { query?: Record<string, string | number | undefined>; body?: unknown; retry?: boolean } = {}) {
    const url = new URL(apiBase() + path);
    for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    const attempts = method === "GET" || opts.retry ? 2 : 1; // never retry a write
    let lastError: HhcApiError | null = null;
    for (let i = 0; i < attempts; i++) {
      let res: Response;
      try {
        res = await this.fetchImpl(url.toString(), {
          method,
          headers: {
            "app-key": this.appKey,
            "User-Agent": USER_AGENT,
            Accept: "application/json",
            ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
          },
          body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
          signal: AbortSignal.timeout(TIMEOUT_MS),
          cache: "no-store",
        });
      } catch {
        lastError = new HhcApiError("Couldn't reach HHC (network error or timeout) - please try again.", 0);
        continue;
      }
      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      if (res.ok) return body;
      lastError = new HhcApiError(friendlyError(res.status, body), res.status);
      if (res.status < 500) break; // 4xx won't change on retry
    }
    throw lastError ?? new HhcApiError("HHC request failed.", 0);
  }

  /** Activates the key for a website. HHC marks a key as used after the first success (a second call returns 403). */
  async verifyAppKey(websiteUrl: string): Promise<{ appName: string; dropshipperId?: number }> {
    const body = (await this.request("POST", "/dropshipper/open/verify_app_key", {
      body: { app_key: this.appKey, website_url: websiteUrl },
    })) as { success?: boolean; app_name?: unknown; dropshipper_id?: unknown } | null;
    if (!body || body.success === false) throw new HhcApiError("HHC rejected the app key.", 403);
    return {
      appName: typeof body.app_name === "string" ? body.app_name.slice(0, 100) : "",
      ...(typeof body.dropshipper_id === "number" ? { dropshipperId: body.dropshipper_id } : {}),
    };
  }

  /** Cheap authenticated call - proves an already-activated key works. */
  async ping(): Promise<void> {
    await this.request("GET", "/dropshipper/open/businessProfiles");
  }

  async listProducts(q: { search?: string; categoryId?: number; supplierId?: number; sort?: HhcProductSort; page?: number; perPage?: number }): Promise<HhcPage<HhcProduct>> {
    const sort = q.sort ? HHC_SORTS[q.sort] : undefined;
    const raw = await this.request("GET", "/dropshipper/open/products", {
      query: {
        search: q.search?.trim().slice(0, 100) || undefined,
        category_id: q.categoryId,
        store_id: q.supplierId,
        sort_by: sort?.[0],
        sort_order: sort?.[1],
        page: q.page && q.page > 0 ? Math.floor(q.page) : 1,
        paginate: Math.min(Math.max(q.perPage ?? 24, 1), 60),
        variation_status: 1,
      },
    });
    return parseHhcProductPage(raw);
  }

  async getProduct(slug: string): Promise<HhcProduct> {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(slug)) throw new HhcApiError("Invalid HHC product.", 400);
    const raw = await this.request("GET", `/dropshipper/open/product/slug/${encodeURIComponent(slug)}`);
    const product = parseHhcProduct(raw);
    if (!product) throw new HhcApiError("HHC returned a product this store can't read.", 502);
    return { ...product, slug: product.slug || slug };
  }

  /**
   * The authoritative product for an import, by HHC id (the list endpoint filtered on id - the
   * spec's list items don't promise a slug). When a slug comes back, the detail endpoint is used
   * for the full gallery; if that call fails the list data is used.
   */
  async getProductById(id: number): Promise<HhcProduct> {
    if (!Number.isInteger(id) || id <= 0) throw new HhcApiError("Invalid HHC product.", 400);
    const raw = await this.request("GET", "/dropshipper/open/products", {
      query: { "filters[0][field]": "id", "filters[0][value]": id, "filters[0][operator]": "=", paginate: 1, variation_status: 1 },
    });
    const listed = parseHhcProductPage(raw).items.find((p) => p.id === id);
    if (!listed) throw new HhcApiError("This product is no longer available on HHC.", 404);
    if (!listed.slug) return listed;
    try {
      const detail = await this.getProduct(listed.slug);
      if (detail.id !== id) return listed;
      // The detail endpoint documents no description/salePrice - keep whatever only the list had.
      return {
        ...listed,
        ...detail,
        descriptionHtml: detail.descriptionHtml || listed.descriptionHtml,
        suggestedPrice: detail.suggestedPrice ?? listed.suggestedPrice,
        gallery: Array.from(new Set([...detail.gallery, ...listed.gallery])),
        thumbnail: detail.thumbnail ?? listed.thumbnail,
        variations: detail.variations.length ? detail.variations : listed.variations,
        type: detail.variations.length ? detail.type : listed.type,
        supplierName: detail.supplierName || listed.supplierName,
        supplierCity: detail.supplierCity || listed.supplierCity,
        pdr: detail.pdr ?? listed.pdr,
      };
    } catch {
      return listed;
    }
  }

  async listCourierCities(opts: { bulky?: boolean } = {}): Promise<HhcCity[]> {
    return parseCourierCities(await this.request("GET", "/dropshipper/open/courier_cities", { query: { is_bulk_order: opts.bulky ? 1 : undefined } }));
  }

  async listBusinessProfiles(): Promise<HhcBusinessProfile[]> {
    return parseBusinessProfiles(await this.request("GET", "/dropshipper/open/businessProfiles", { query: { paginate: 50 } }));
  }

  /** HHC's cost calculation for an order before placing it (no order is created). */
  async checkoutPreview(body: { products: unknown[]; payment_method: string; shp_type: number; destination_city: string }): Promise<HhcCheckoutPreview> {
    // A read-only calculation: safe to retry like a GET.
    return parseCheckoutPreview(await this.request("POST", "/dropshipper/open/checkout", { body, retry: true }));
  }

  /**
   * Places a real order with HHC. NEVER retried: if the connection drops or HHC answers 5xx the
   * order may or may not exist - the caller must treat that as "unknown" and let a person check.
   */
  async placeOrder(body: Record<string, unknown>): Promise<HhcOrderStatus> {
    const raw = await this.request("POST", "/dropshipper/open/orders", { body });
    const order = parseOrderStatus(raw);
    if (!order) throw new HhcApiError("HHC accepted the order but didn't return its number - check your HHC orders.", 502);
    return order;
  }

  /** Recent orders, newest first (for status/tracking sync - only the list carries tracking numbers). */
  async listOrders(page = 1, perPage = 100): Promise<HhcPage<HhcOrderStatus>> {
    return parseOrderStatusPage(
      await this.request("GET", "/dropshipper/open/orders", { query: { page, paginate: Math.min(Math.max(perPage, 1), 100), field: "id", sort: "desc" } })
    );
  }

  async listRcpOrders(): Promise<HhcRcpOrder[]> {
    return parseRcpOrders(await this.request("GET", "/dropshipper/open/rcp_orders", { query: { paginate: 100 } }));
  }

  /** Records the store's decision on a failed delivery: 17 = re-attempt, 20 = return. */
  async rcpDecision(orderId: number, decision: "reattempt" | "return", reason: string): Promise<void> {
    if (!Number.isInteger(orderId) || orderId <= 0) throw new HhcApiError("Invalid HHC order.", 400);
    await this.request("POST", "/dropshipper/open/rcp_status_update", {
      body: { order_id: orderId, ord_status_id: decision === "reattempt" ? 17 : 20, reason: reason.trim().slice(0, 255) || null },
    });
  }

  /** HHC suppliers ("stores"), active only, busiest first - for browsing one supplier's catalog. */
  async listSuppliers(q: { search?: string; page?: number } = {}): Promise<HhcPage<HhcSupplier>> {
    return parseHhcSuppliers(
      await this.request("GET", "/dropshipper/open/stores", {
        query: { search: q.search?.trim().slice(0, 100) || undefined, status: 1, paginate: 100, page: q.page && q.page > 0 ? Math.floor(q.page) : 1 },
      })
    );
  }

  /** Every top-level category with its sub-categories (HHC paginates; at most 5 pages of 100). */
  async listCategories(): Promise<HhcCategory[]> {
    const all: HhcCategory[] = [];
    for (let page = 1; page <= 5; page++) {
      const raw = await this.request("GET", "/dropshipper/open/category", { query: { paginate: 100, page, field: "name", sort: "asc" } });
      const items = parseHhcCategories(raw);
      all.push(...items);
      const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
      const total = Number(r.total);
      if (!items.length || !Number.isFinite(total) || all.length >= total) break;
    }
    const seen = new Set<number>();
    return all.filter((c) => !seen.has(c.id) && (seen.add(c.id), true));
  }
}
