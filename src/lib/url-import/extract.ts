import { sanitizeSupplierHtml } from "@/lib/integrations/hhc/hhc-data";

/**
 * Turns another website's product page into one product shape (pure - no network; unit-tested
 * in scripts/test-url-import.ts). Sources, best first:
 *  1. Shopify's public product JSON (/products/<handle>.js) - full variants and images;
 *  2. WooCommerce's public Store API (/wp-json/wc/store/v1/products) - prices, images, options;
 *  3. schema.org Product data (JSON-LD / microdata) that most shops publish for Google;
 *  4. OpenGraph / basic meta tags (name, picture, sometimes price).
 * Everything returned is untrusted text: lengths are capped, descriptions go through the same
 * allow-list sanitiser as HHC imports, and only absolute http(s) image URLs survive.
 */

export type ImportPlatform = "shopify" | "woocommerce" | "structured-data" | "basic";

export interface ImportedOption {
  name: string;
  values: string[];
}

export interface ImportedVariant {
  selections: Record<string, string>;
  price?: number;
  compareAtPrice?: number;
  image?: string;
  available?: boolean;
}

export interface ImportedProduct {
  sourceUrl: string;
  sourceHost: string;
  platform: ImportPlatform;
  name: string;
  descriptionHtml: string;
  images: string[];
  price?: number;
  compareAtPrice?: number;
  currency?: string;
  brand?: string;
  inStock?: boolean;
  options: ImportedOption[];
  variants: ImportedVariant[];
}

export const LIMITS = { name: 200, images: 12, options: 3, values: 40, variants: 100, brand: 80 } as const;

// ---------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  copy: "©",
  reg: "®",
  trade: "™",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** One clean line of text (tags removed, entities decoded, whitespace collapsed, capped). */
export function cleanText(value: unknown, max: number = LIMITS.name): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  return decodeEntities(String(value).replace(/<[^>]*>/g, " "))
    .replace(/[\u0000-\u001f\u007f ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** "Rs. 1,250.00" / "1250" / 1250 -> 1250; anything not a sane positive price -> undefined. */
export function parsePrice(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) && value > 0 && value < 100_000_000 ? Math.round(value * 100) / 100 : undefined;
  if (typeof value !== "string") return undefined;
  const m = /\d[\d,]*(?:\.\d+)?/.exec(value.replace(/\s/g, ""));
  if (!m) return undefined;
  return parsePrice(Number(m[0].replace(/,/g, "")));
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Plain-text description -> safe paragraphs. */
export function textToHtml(text: string): string {
  const clean = decodeEntities(text).replace(/\r/g, "").trim();
  if (!clean) return "";
  return clean
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("")
    .slice(0, 20_000);
}

/** Absolute http(s) image URL (protocol-relative "//cdn..." becomes https), or undefined. */
export function absoluteImage(value: unknown, base: string): string | undefined {
  if (typeof value !== "string") return undefined;
  const raw = decodeEntities(value.trim());
  if (!raw || raw.startsWith("data:") || raw.length > 2048) return undefined;
  try {
    const u = new URL(raw.startsWith("//") ? `https:${raw}` : raw, base);
    if (u.protocol !== "https:" && u.protocol !== "http:") return undefined;
    if (u.username || u.password) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

function uniqueImages(list: (string | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const u of list) {
    if (!u) continue;
    // The same Shopify/CDN picture often appears with different ?v= / size params.
    const key = u.replace(/[?#].*$/, "").replace(/_(\d+x\d*|\d*x\d+|small|medium|large|grande|master)(?=\.[a-z]+$)/i, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(u);
    if (out.length >= LIMITS.images) break;
  }
  return out;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

function cleanOptions(options: ImportedOption[]): ImportedOption[] {
  return options
    .map((o) => ({ name: cleanText(o.name, 40), values: Array.from(new Set(o.values.map((v) => cleanText(v, 60)).filter(Boolean))).slice(0, LIMITS.values) }))
    .filter((o) => o.name && o.values.length)
    .slice(0, LIMITS.options);
}

// ---------------------------------------------------------------------------------------------
// HTML meta / JSON-LD
// ---------------------------------------------------------------------------------------------

function attr(tag: string, name: string): string | undefined {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? (m[2] ?? m[3] ?? m[4]) : undefined;
}

/** All <meta> tags as [key, content] pairs (key = property / name / itemprop, lower-cased). */
function metaTags(html: string): [string, string][] {
  const out: [string, string][] = [];
  for (const m of Array.from(html.matchAll(/<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi))) {
    const tag = m[0];
    const key = (attr(tag, "property") ?? attr(tag, "name") ?? attr(tag, "itemprop"))?.toLowerCase();
    const content = attr(tag, "content");
    if (key && content !== undefined) out.push([key, decodeEntities(content)]);
  }
  return out;
}

function jsonLdBlocks(html: string): unknown[] {
  const out: unknown[] = [];
  for (const m of Array.from(html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi))) {
    const raw = m[1].trim().replace(/^<!\[CDATA\[|\]\]>$/g, "");
    if (!raw || raw.length > 1_000_000) continue;
    try {
      out.push(JSON.parse(raw));
    } catch {
      // Some shops put stray control characters / trailing commas in JSON-LD - try once more.
      try {
        out.push(JSON.parse(raw.replace(/[\u0000-\u001f]+/g, " ").replace(/,\s*([}\]])/g, "$1")));
      } catch {
        /* not usable */
      }
    }
  }
  return out;
}

const typeIs = (node: Record<string, unknown>, ...types: string[]) =>
  asArray(node["@type"]).some((t) => typeof t === "string" && types.includes(t.replace(/^.*[/#]/, "")));

/** Finds schema.org Product / ProductGroup nodes anywhere in the JSON-LD (arrays, @graph, nesting). */
function findProductNodes(blocks: unknown[]): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  const walk = (node: unknown, depth: number): void => {
    if (depth > 6 || found.length > 10) return;
    if (Array.isArray(node)) return node.forEach((n) => walk(n, depth + 1));
    if (!isRecord(node)) return;
    if (typeIs(node, "Product", "ProductGroup", "IndividualProduct", "ProductModel")) found.push(node);
    for (const key of ["@graph", "mainEntity", "itemListElement", "item"]) if (key in node) walk(node[key], depth + 1);
  };
  blocks.forEach((b) => walk(b, 0));
  // A ProductGroup (all variants) beats a single variant Product.
  return found.sort((a, b) => Number(typeIs(b, "ProductGroup")) - Number(typeIs(a, "ProductGroup")));
}

function ldImages(value: unknown, base: string): string[] {
  return asArray(value)
    .flatMap((v) => (isRecord(v) ? [v.url ?? v.contentUrl] : [v]))
    .map((v) => absoluteImage(v, base))
    .filter((v): v is string => Boolean(v));
}

interface LdOffer {
  price?: number;
  compareAtPrice?: number;
  currency?: string;
  inStock?: boolean;
}

function ldOffer(offers: unknown): LdOffer {
  const list = asArray(offers).filter(isRecord);
  const prices: number[] = [];
  let currency: string | undefined;
  let inStock: boolean | undefined;
  let compareAt: number | undefined;
  for (const o of list) {
    const nested = asArray(o.offers).filter(isRecord);
    for (const n of nested.length ? nested : [o]) {
      const spec = asArray(n.priceSpecification).filter(isRecord);
      const p = parsePrice(n.price ?? n.lowPrice ?? spec.find((s) => !String(s.priceType ?? "").includes("ListPrice"))?.price);
      if (p !== undefined) prices.push(p);
      // A "ListPrice" price specification is the crossed-out "was" price.
      const listPrice = parsePrice(spec.find((s) => String(s.priceType ?? "").includes("ListPrice"))?.price);
      if (listPrice !== undefined && compareAt === undefined) compareAt = listPrice;
      currency ??= typeof n.priceCurrency === "string" ? n.priceCurrency : undefined;
      if (typeof n.availability === "string") inStock = (inStock ?? false) || /InStock|LimitedAvailability|PreOrder|OnlineOnly/i.test(n.availability);
    }
    if (o.lowPrice !== undefined) {
      const low = parsePrice(o.lowPrice);
      if (low !== undefined) prices.push(low);
    }
  }
  const price = prices.length ? Math.min(...prices) : undefined;
  return { price, compareAtPrice: compareAt && price && compareAt > price ? compareAt : undefined, currency: currency?.toUpperCase().slice(0, 3), inStock };
}

const VARIANT_PROPS = ["color", "size", "material", "pattern"] as const;

function fromJsonLd(node: Record<string, unknown>, base: string): Partial<ImportedProduct> {
  const offer = ldOffer(node.offers);
  const images = ldImages(node.image, base);
  const brand = isRecord(node.brand) ? node.brand.name : node.brand;
  const out: Partial<ImportedProduct> = {
    name: cleanText(node.name),
    descriptionHtml: typeof node.description === "string" ? (/<[a-z][^>]*>/i.test(node.description) ? sanitizeSupplierHtml(node.description) : textToHtml(node.description)) : "",
    images,
    price: offer.price,
    compareAtPrice: offer.compareAtPrice,
    currency: offer.currency,
    brand: cleanText(brand, LIMITS.brand) || undefined,
    inStock: offer.inStock,
    options: [],
    variants: [],
  };
  // ProductGroup: variants carry their own color/size and offer.
  const variants = asArray(node.hasVariant).filter(isRecord).slice(0, LIMITS.variants);
  if (variants.length) {
    const values = new Map<string, string[]>();
    const mapped: ImportedVariant[] = [];
    for (const v of variants) {
      const selections: Record<string, string> = {};
      for (const prop of VARIANT_PROPS) {
        const val = cleanText(v[prop], 60);
        if (!val) continue;
        const name = prop[0].toUpperCase() + prop.slice(1);
        selections[name] = val;
        const list = values.get(name) ?? [];
        if (!list.includes(val)) list.push(val);
        values.set(name, list);
      }
      if (!Object.keys(selections).length) continue;
      const vo = ldOffer(v.offers);
      mapped.push({ selections, price: vo.price, compareAtPrice: vo.compareAtPrice, image: ldImages(v.image, base)[0], available: vo.inStock });
      if (!out.images?.length) out.images = ldImages(v.image, base);
    }
    if (mapped.length) {
      out.options = cleanOptions(Array.from(values, ([name, vals]) => ({ name, values: vals })));
      out.variants = mapped;
      const prices = mapped.map((m) => m.price).filter((p): p is number => p !== undefined);
      if (out.price === undefined && prices.length) out.price = Math.min(...prices);
      out.currency ??= ldOffer(variants[0].offers).currency;
    }
  }
  return out;
}

/** Inner HTML of the element whose opening tag starts at `start` (nested same-name tags matched). */
function elementInner(html: string, start: number, maxLen = 60_000): string | null {
  const open = /^<([a-z][a-z0-9]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>/i.exec(html.slice(start, start + 4000));
  if (!open) return null;
  const re = new RegExp(`<(/?)${open[1]}\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, "gi");
  re.lastIndex = start + open[0].length;
  let depth = 1;
  for (let m = re.exec(html); m && m.index < start + maxLen; m = re.exec(html)) {
    if (m[1]) depth--;
    else if (!m[0].endsWith("/>")) depth++;
    if (depth === 0) return html.slice(start + open[0].length, m.index);
  }
  return null;
}

const MONEY = /(?:PKR|Rs\.?|₨)\s*([\d,]+(?:\.\d{1,2})?)/gi;
const OLD_PRICE = /<(del|s|strike)\b[\s\S]*?<\/\1>|<[a-z]+\b[^>]*class\s*=\s*["'][^"']*\b(?:old|regular|compare|was|line-through|crossed)[^"']*["'][^>]*>[\s\S]{0,200}?<\/[a-z]+>/gi;
const NOT_PRODUCT_PICTURE = /logo|icon|sprite|avatar|placeholder|loader|loading|payment|banner|flag|\.svg(\?|$)|\.gif(\?|$)/i;

/**
 * Last resort for shops that publish no product data for Google (no JSON-LD, no OpenGraph): read the
 * page itself - name from the <h1>, price from the first rupee amount after it (a crossed-out one is
 * the "was" price), pictures from the gallery (images whose alt text is the product name, else
 * product pictures near the <h1>), description from the "description" block.
 */
export function extractFromBody(html: string, pageUrl: string): Partial<ImportedProduct> {
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const name = h1 ? cleanText(h1[1]) : "";
  const at = h1?.index ?? -1;
  const out: Partial<ImportedProduct> = { name, options: [], variants: [] };
  if (at >= 0) {
    const after = html.slice(at, at + 8000);
    const oldPrices: number[] = [];
    const withoutOld = after.replace(OLD_PRICE, (block) => {
      for (const m of Array.from(cleanText(block, 400).matchAll(MONEY))) {
        const p = parsePrice(m[1]);
        if (p !== undefined) oldPrices.push(p);
      }
      return " ";
    });
    const text = cleanText(withoutOld, 8000);
    const first = Array.from(text.matchAll(MONEY))[0];
    const price = first ? parsePrice(first[1]) : undefined;
    if (price !== undefined) {
      out.price = price;
      out.currency = "PKR";
      const was = oldPrices.find((p) => p > price);
      if (was) out.compareAtPrice = was;
    }
    const stockText = text.slice(0, 1500);
    if (/out of stock|sold out|unavailable/i.test(stockText)) out.inStock = false;
    else if (/in stock|available/i.test(stockText)) out.inStock = true;
  }

  const imgs = Array.from(html.matchAll(/<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)).map((m) => {
    const tag = m[0];
    const src = attr(tag, "data-zoom-image") ?? attr(tag, "data-large_image") ?? attr(tag, "data-src") ?? attr(tag, "src");
    return { index: m.index ?? 0, src: absoluteImage(src, pageUrl), alt: cleanText(attr(tag, "alt") ?? "", 200).toLowerCase() };
  });
  const prefix = name.toLowerCase().slice(0, 24);
  let gallery = prefix.length >= 8 ? imgs.filter((i) => i.alt.startsWith(prefix)) : [];
  if (!gallery.length && at >= 0) gallery = imgs.filter((i) => i.index > at - 60_000 && i.index < at + 5_000 && i.src && !NOT_PRODUCT_PICTURE.test(i.src));
  out.images = uniqueImages(gallery.map((i) => i.src).filter((u) => u && !NOT_PRODUCT_PICTURE.test(u)));

  const descRe = /<(?:div|section|article)\b[^>]*\b(?:class|id)\s*=\s*["'][^"']*description[^"']*["'][^>]*>/gi;
  for (const m of Array.from(html.matchAll(descRe))) {
    if (at >= 0 && (m.index ?? 0) < at) continue;
    const inner = elementInner(html, m.index ?? 0);
    if (!inner) continue;
    const safe = sanitizeSupplierHtml(inner.replace(/^\s*<h[1-6][^>]*>\s*(product\s+)?description\s*<\/h[1-6]>/i, ""));
    if (safe.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().length >= 20) {
      out.descriptionHtml = safe;
      break;
    }
  }
  return out;
}

/** Product data any page can give us: JSON-LD first, then OpenGraph / microdata, then the page itself. */
export function extractFromHtml(html: string, pageUrl: string): Partial<ImportedProduct> {
  const head = html.slice(0, 2_000_000);
  const ld = findProductNodes(jsonLdBlocks(head))[0];
  const fromLd = ld ? fromJsonLd(ld, pageUrl) : undefined;
  const body = extractFromBody(head, pageUrl);
  const meta = metaTags(head);
  const get = (...keys: string[]) => {
    for (const k of keys) {
      const hit = meta.find(([key, v]) => key === k && v.trim());
      if (hit) return hit[1].trim();
    }
    return undefined;
  };
  const metaImages = meta.filter(([k]) => k === "og:image" || k === "og:image:secure_url" || k === "twitter:image" || k === "image").map(([, v]) => absoluteImage(v, pageUrl));
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1];
  const metaName = cleanText(get("og:title", "twitter:title", "name") ?? "");
  const ogDesc = get("og:description", "twitter:description");
  const siteDesc = get("description");
  const metaPrice = parsePrice(get("product:price:amount", "og:price:amount", "price", "twitter:data1"));
  const metaCurrency = get("product:price:currency", "og:price:currency", "pricecurrency")?.toUpperCase().slice(0, 3);
  const availability = get("product:availability", "og:availability", "availability");

  const base: Partial<ImportedProduct> = {
    name: metaName || body.name || cleanText(title ?? ""),
    // The page's own description block beats a meta description (often the shop's slogan).
    descriptionHtml: body.descriptionHtml || (ogDesc ? textToHtml(ogDesc) : siteDesc ? textToHtml(siteDesc) : ""),
    images: uniqueImages([...metaImages, ...(body.images ?? [])]),
    price: metaPrice ?? body.price,
    compareAtPrice: metaPrice === undefined ? body.compareAtPrice : undefined,
    currency: metaCurrency ?? (metaPrice === undefined ? body.currency : undefined),
    inStock: availability ? /in ?stock|instock|available/i.test(availability) && !/out/i.test(availability) : body.inStock,
    options: [],
    variants: [],
  };
  if (!fromLd) return base;
  return {
    ...base,
    ...Object.fromEntries(Object.entries(fromLd).filter(([, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0))),
    images: uniqueImages([...(fromLd.images ?? []), ...(base.images ?? [])]),
  };
}

/** Platform hints from the page itself. */
export function detectPlatform(html: string): { shopify: boolean; woocommerce: boolean; shopifyCurrency?: string; wooProductId?: number } {
  const head = html.slice(0, 2_000_000);
  const shopify = /cdn\.shopify\.com|Shopify\.shop\s*=|shopify-section/i.test(head);
  const woocommerce = /woocommerce|wc-block|\/wp-content\/plugins\/woocommerce/i.test(head);
  const cur = /Shopify\.currency\s*=\s*\{[^}]*"active"\s*:\s*"([A-Z]{3})"/.exec(head)?.[1];
  const pid = /\bpostid-(\d+)\b/.exec(head)?.[1] ?? /[?&]p=(\d+)['"]/.exec(/<link[^>]+rel=["']shortlink["'][^>]*>/i.exec(head)?.[0] ?? "")?.[1];
  return { shopify, woocommerce, shopifyCurrency: cur, wooProductId: pid ? Number(pid) : undefined };
}

// ---------------------------------------------------------------------------------------------
// Shopify /products/<handle>.js  and  /collections/<handle>/products.json
// ---------------------------------------------------------------------------------------------

/** Shopify prices: integer cents in the .js endpoint, decimal strings ("1500.00") in products.json. */
const cents = (v: unknown) => (typeof v === "number" ? parsePrice(v / 100) : parsePrice(v));

export function fromShopifyJson(json: unknown, pageUrl: string): Partial<ImportedProduct> | null {
  if (!isRecord(json) || typeof json.title !== "string" || !Array.isArray(json.variants)) return null;
  const optionDefs = asArray(json.options).map((o, i) => (isRecord(o) ? { name: cleanText(o.name, 40), values: asArray(o.values).map((v) => cleanText(v, 60)) } : { name: cleanText(o, 40) || `Option ${i + 1}`, values: [] as string[] }));
  const isDefault = optionDefs.length <= 1 && json.variants.length <= 1;
  const variantsRaw = json.variants.filter(isRecord).slice(0, LIMITS.variants);
  const variants: ImportedVariant[] = [];
  const values = optionDefs.map(() => [] as string[]);
  if (!isDefault) {
    for (const v of variantsRaw) {
      const selections: Record<string, string> = {};
      optionDefs.slice(0, LIMITS.options).forEach((def, i) => {
        const val = cleanText(v[`option${i + 1}`], 60);
        if (!val || !def.name) return;
        selections[def.name] = val;
        if (!values[i].includes(val)) values[i].push(val);
      });
      if (!Object.keys(selections).length) continue;
      const img = isRecord(v.featured_image) ? v.featured_image.src : undefined;
      variants.push({
        selections,
        price: cents(v.price),
        compareAtPrice: cents(v.compare_at_price),
        image: absoluteImage(img, pageUrl),
        available: typeof v.available === "boolean" ? v.available : undefined,
      });
    }
  }
  // products.json (collections) has no product-level price: use the cheapest option's.
  const variantPrices = variantsRaw.map((v) => cents(v.price)).filter((n): n is number => n !== undefined);
  const cheapest = variantsRaw.find((v) => cents(v.price) === Math.min(...variantPrices)) ?? variantsRaw[0] ?? {};
  const price = cents(json.price) ?? cents(cheapest.price);
  const compare = cents(json.compare_at_price) ?? cents(cheapest.compare_at_price);
  return {
    platform: "shopify",
    name: cleanText(json.title),
    descriptionHtml: sanitizeSupplierHtml(typeof json.description === "string" ? json.description : typeof json.body_html === "string" ? json.body_html : ""),
    images: uniqueImages(asArray(json.images).map((i) => absoluteImage(isRecord(i) ? i.src : i, pageUrl))),
    price,
    compareAtPrice: compare && price && compare > price ? compare : undefined,
    brand: cleanText(json.vendor, LIMITS.brand) || undefined,
    inStock: typeof json.available === "boolean" ? json.available : undefined,
    options: variants.length ? cleanOptions(optionDefs.map((d, i) => ({ name: d.name, values: values[i] ?? [] }))) : [],
    variants,
  };
}

// ---------------------------------------------------------------------------------------------
// WooCommerce Store API (/wp-json/wc/store/v1/products)
// ---------------------------------------------------------------------------------------------

export function fromWooStoreApi(json: unknown, pageUrl: string): Partial<ImportedProduct> | null {
  const item = Array.isArray(json) ? json[0] : json;
  if (!isRecord(item) || typeof item.name !== "string" || !isRecord(item.prices)) return null;
  const prices = item.prices;
  const unit = Number(prices.currency_minor_unit ?? 2);
  const money = (v: unknown) => {
    const n = typeof v === "string" && /^\d+$/.test(v) ? Number(v) : typeof v === "number" ? v : NaN;
    return Number.isFinite(n) && Number.isInteger(unit) && unit >= 0 && unit <= 4 ? parsePrice(n / 10 ** unit) : undefined;
  };
  const range = isRecord(prices.price_range) ? prices.price_range : undefined;
  const price = money(prices.price) ?? money(range?.min_amount);
  const regular = money(prices.regular_price);
  const attrs = asArray(item.attributes).filter(isRecord);
  const varAttrs = attrs.filter((a) => a.has_variations === true);
  const options = cleanOptions(varAttrs.map((a) => ({ name: String(a.name ?? ""), values: asArray(a.terms).filter(isRecord).map((t) => String(t.name ?? "")) })));
  const variants: ImportedVariant[] = [];
  for (const v of asArray(item.variations).filter(isRecord).slice(0, LIMITS.variants)) {
    const selections: Record<string, string> = {};
    for (const a of asArray(v.attributes).filter(isRecord)) {
      const opt = options.find((o) => o.name.toLowerCase() === cleanText(a.name, 40).toLowerCase());
      // Woo stores the term slug ("extra-large"); show the matching term name ("Extra Large").
      const raw = cleanText(a.value, 60);
      const val = opt?.values.find((x) => x.toLowerCase() === raw.toLowerCase() || x.toLowerCase().replace(/\s+/g, "-") === raw.toLowerCase()) ?? raw;
      if (opt && val) selections[opt.name] = val;
    }
    if (Object.keys(selections).length) variants.push({ selections });
  }
  const desc = typeof item.description === "string" && item.description.trim() ? item.description : typeof item.short_description === "string" ? item.short_description : "";
  return {
    platform: "woocommerce",
    name: cleanText(item.name),
    descriptionHtml: sanitizeSupplierHtml(desc),
    images: uniqueImages(asArray(item.images).map((i) => absoluteImage(isRecord(i) ? i.src : i, pageUrl))),
    price,
    compareAtPrice: regular && price && regular > price ? regular : undefined,
    currency: typeof prices.currency_code === "string" ? prices.currency_code.toUpperCase().slice(0, 3) : undefined,
    inStock: typeof item.is_in_stock === "boolean" ? item.is_in_stock : undefined,
    options: variants.length ? options : [],
    variants,
  };
}

// ---------------------------------------------------------------------------------------------
// Merge + final checks
// ---------------------------------------------------------------------------------------------

/** Platform data wins; the page's own meta fills gaps (currency, pictures, description). */
export function mergeImported(pageUrl: string, primary: Partial<ImportedProduct> | null, page: Partial<ImportedProduct>): ImportedProduct {
  const p = primary ?? {};
  const pick = <K extends keyof ImportedProduct>(k: K) => (p[k] !== undefined && p[k] !== "" ? p[k] : page[k]);
  const variants = (p.variants?.length ? p.variants : page.variants ?? []).slice(0, LIMITS.variants);
  const options = p.variants?.length ? p.options ?? [] : page.options ?? [];
  const url = new URL(pageUrl);
  return {
    sourceUrl: url.toString(),
    sourceHost: url.hostname.replace(/^www\./, ""),
    platform: p.platform ?? (page.price !== undefined || page.variants?.length ? "structured-data" : "basic"),
    name: (pick("name") as string | undefined) ?? "",
    descriptionHtml: (pick("descriptionHtml") as string | undefined) ?? "",
    images: uniqueImages([...(p.images ?? []), ...(page.images ?? [])]),
    price: pick("price") as number | undefined,
    compareAtPrice: pick("compareAtPrice") as number | undefined,
    currency: pick("currency") as string | undefined,
    brand: pick("brand") as string | undefined,
    inStock: pick("inStock") as boolean | undefined,
    options: variants.length ? options : [],
    variants,
  };
}

/** Selling price for a variant when the merchant sets one price for the product: keeps the source's gaps between options. */
export function shiftedPrice(sourceVariant: number | undefined, sourceBase: number | undefined, myBase: number): number {
  if (sourceVariant === undefined || sourceBase === undefined) return myBase;
  return Math.max(0, Math.round(myBase + (sourceVariant - sourceBase)));
}
