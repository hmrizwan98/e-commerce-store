import "server-only";
import { parsePublicUrl, safeFetch, safeFetchJson, UrlImportError } from "./safe-fetch";
import { detectPlatform, extractFromHtml, fromShopifyJson, fromWooStoreApi, mergeImported, type ImportedProduct } from "./extract";

export type CollectionItem = { url: string; product: ImportedProduct | null };

/**
 * Reads one product page (server side) and returns what we could find. Shopify's product JSON is
 * asked for in parallel with the page, so a Shopify product still imports when the page itself
 * is slow or blocked; WooCommerce's Store API is only asked when the page looks like WordPress.
 */

const BLOCK_HINT =
  "This website blocked the importer (it only lets real browsers in). Open the product in your browser and copy the details, or try the product's page on another site that sells it.";

function shopifyHandle(url: URL): { prefix: string; handle: string } | null {
  const m = /^(.*?)\/products\/([^/?#]+)\/?$/.exec(url.pathname);
  if (!m) return null;
  const handle = decodeURIComponent(m[2]).replace(/\.(js|json|html?)$/i, "");
  return /^[\w-]{1,255}$/u.test(handle) ? { prefix: m[1].replace(/\/collections\/[^/]+$/, ""), handle } : null;
}

function wooSlug(url: URL): string | null {
  const parts = url.pathname.split("/").filter(Boolean);
  const last = parts[parts.length - 1];
  return last && /^[\w%-]{1,200}$/.test(last) ? decodeURIComponent(last) : null;
}

export async function fetchProductFromUrl(raw: string, opts: { deadline?: number } = {}): Promise<ImportedProduct> {
  const url = parsePublicUrl(raw);
  const deadline = opts.deadline ?? Date.now() + 25_000;
  const shop = shopifyHandle(url);

  const [pageResult, shopifyJson] = await Promise.all([
    safeFetch(url, { deadline, timeoutMs: 15_000 }).then(
      (r) => ({ ok: true as const, r }),
      (err: unknown) => ({ ok: false as const, err })
    ),
    shop ? safeFetchJson(`${url.origin}${shop.prefix}/products/${encodeURIComponent(shop.handle)}.js`, { deadline, timeoutMs: 10_000 }) : Promise.resolve(null),
  ]);

  const fromShopify = shopifyJson ? fromShopifyJson(shopifyJson, url.toString()) : null;
  const page = pageResult.ok ? pageResult.r : null;
  const isHtml = page && page.status >= 200 && page.status < 300 && /html|xml/.test(page.contentType || "text/html");
  const html = isHtml ? page.body.toString("utf8") : "";

  if (!fromShopify && !html) {
    if (!pageResult.ok) throw pageResult.err instanceof UrlImportError ? pageResult.err : new UrlImportError("Couldn't open that page.", 502);
    if (page && page.status === 429) throw new UrlImportError("This website is limiting requests right now - wait a few minutes and try again (or import its category link, which reads many products at once).", 429);
    if (page && [401, 403, 503].includes(page.status)) throw new UrlImportError(BLOCK_HINT, 403);
    if (page && page.status === 404) throw new UrlImportError("That page doesn't exist (404) - check the link.", 404);
    if (page && page.status >= 400) throw new UrlImportError(`The website answered with an error (${page.status}).`, 502);
    throw new UrlImportError("That link isn't a web page (it may be a file or a picture).", 415);
  }

  const fromPage = html ? extractFromHtml(html, page?.url ?? url.toString()) : {};
  const hints = html ? detectPlatform(html) : { shopify: false, woocommerce: false };

  let primary = fromShopify;
  if (primary && !fromPage.currency && "shopifyCurrency" in hints && hints.shopifyCurrency) primary = { ...primary, currency: hints.shopifyCurrency };

  if (!primary && hints.woocommerce) {
    const api = `${url.origin}/wp-json/wc/store/v1/products`;
    const slug = wooSlug(new URL(page?.url ?? url.toString()));
    const json =
      ("wooProductId" in hints && hints.wooProductId ? await safeFetchJson(`${api}/${hints.wooProductId}`, { deadline, timeoutMs: 8_000 }) : null) ??
      (slug ? await safeFetchJson(`${api}?slug=${encodeURIComponent(slug)}`, { deadline, timeoutMs: 8_000 }) : null);
    primary = json ? fromWooStoreApi(json, url.toString()) : null;
  }

  const product = mergeImported(page?.url ?? url.toString(), primary, fromPage);
  // Captcha / "are you a robot" pages answer 200 with no product in them.
  if (!product.name || (!product.images.length && product.price === undefined)) {
    if (/captcha|cf-chl|are you a robot|access denied|unusual traffic|verify you are human/i.test(html.slice(0, 200_000))) {
      throw new UrlImportError(BLOCK_HINT, 403);
    }
    throw new UrlImportError("Couldn't find product details on that page. Use the link of a single product's page (not the home page or a search page).", 422);
  }
  return product;
}

/**
 * A category / collection link -> its products (first 50). Shopify collections and WooCommerce
 * categories return each product's full data in ONE request, so the list is built from that
 * instead of opening 50 product pages (which shops rate-limit). Returns null for other links.
 */
export async function expandCollectionUrl(raw: string): Promise<CollectionItem[] | null> {
  const url = parsePublicUrl(raw);
  const deadline = Date.now() + 20_000;
  const shopify = /^(.*?)\/collections\/([\w-]{1,255})\/?$/.exec(url.pathname);
  if (shopify) {
    const json = await safeFetchJson(`${url.origin}${shopify[1]}/collections/${shopify[2]}/products.json?limit=50`, { deadline, maxBytes: 8 * 1024 * 1024 });
    const products = json && typeof json === "object" && Array.isArray((json as { products?: unknown }).products) ? (json as { products: Record<string, unknown>[] }).products : null;
    if (products) {
      const out: CollectionItem[] = [];
      for (const p of products.slice(0, 50)) {
        if (typeof p?.handle !== "string" || !/^[\w-]{1,255}$/u.test(p.handle)) continue;
        const productUrl = `${url.origin}${shopify[1]}/products/${p.handle}`;
        const data = fromShopifyJson(p, productUrl);
        const product = data ? mergeImported(productUrl, data, {}) : null;
        out.push({ url: productUrl, product: product && product.name ? product : null });
      }
      return out;
    }
  }
  const woo = /\/product-category\/(?:[^/]+\/)*([\w%-]{1,200})\/?$/.exec(url.pathname);
  if (woo) {
    const api = `${url.origin}/wp-json/wc/store/v1/products`;
    const slug = decodeURIComponent(woo[1]);
    const cats = await safeFetchJson(`${api}/categories?per_page=100&slug=${encodeURIComponent(slug)}`, { deadline });
    const cat = Array.isArray(cats) ? (cats as { id?: unknown; slug?: unknown }[]).find((c) => c.slug === slug) : null;
    if (cat && typeof cat.id === "number") {
      const items = await safeFetchJson(`${api}?category=${cat.id}&per_page=50`, { deadline, maxBytes: 8 * 1024 * 1024 });
      if (Array.isArray(items)) {
        const out: CollectionItem[] = [];
        for (const item of items.slice(0, 50) as Record<string, unknown>[]) {
          const link = typeof item?.permalink === "string" ? item.permalink : "";
          let sameSite = false;
          try {
            sameSite = new URL(link).hostname === url.hostname;
          } catch {
            /* skip */
          }
          if (!sameSite) continue;
          const data = fromWooStoreApi(item, link);
          const product = data ? mergeImported(link, data, {}) : null;
          out.push({ url: link, product: product && product.name ? product : null });
        }
        return out;
      }
    }
  }
  return null;
}
