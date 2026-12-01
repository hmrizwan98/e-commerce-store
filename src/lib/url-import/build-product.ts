import type { ProductAttribute } from "@/types/product";
import type { ProductFormInput, ProductVariantInput } from "@/app/(admin)/admin/(protected)/products/actions";
import { cleanText, shiftedPrice, type ImportedProduct } from "./extract";

/**
 * Imported page + the admin's choices -> a normal product (pure; unit-tested). Pricing:
 *  - "set":    the admin types the product price; each option keeps the source's price gap
 *              (source Rs.1000 / Rs.1200 options, my price Rs.900 -> Rs.900 / Rs.1100);
 *  - "markup": source price + % or Rs. on every option.
 */

export type UrlPricing =
  | { mode: "set"; price: number; compareAtPrice?: number }
  | { mode: "markup"; type: "percent" | "fixed"; value: number };

export interface BuildChoices {
  name: string;
  slug: string;
  status: "draft" | "active";
  categoryId?: string;
  pricing: UrlPricing;
  /** Stock for the product (or for EACH option). */
  stock: number;
  includeVariants: boolean;
  /** Stored picture URLs in display order. */
  images: string[];
  /** Source picture URL -> stored URL (for option pictures). */
  imageMap: Map<string, string>;
}

export function validateUrlPricing(p: UrlPricing, sourcePrice: number | undefined): string | null {
  if (!p || (p.mode !== "set" && p.mode !== "markup")) return "Choose how to price the product.";
  if (p.mode === "set") {
    if (!Number.isFinite(p.price) || p.price <= 0) return "Enter your selling price.";
    if (p.price > 10_000_000) return "That price is too high.";
    if (p.compareAtPrice !== undefined && (!Number.isFinite(p.compareAtPrice) || p.compareAtPrice < 0)) return "The compare-at price can't be negative.";
    return null;
  }
  if (p.type !== "percent" && p.type !== "fixed") return "Choose a markup type.";
  if (!Number.isFinite(p.value) || p.value < 0) return "Markup can't be negative.";
  if (p.type === "percent" && p.value > 1000) return "Markup percent is too high.";
  if (p.type === "fixed" && p.value > 1_000_000) return "Markup amount is too high.";
  if (sourcePrice === undefined) return "No price was found on that page - open it and type your price.";
  return null;
}

export function buildProductInput(src: ImportedProduct, c: BuildChoices): { input: ProductFormInput; warnings: string[] } {
  const warnings: string[] = [];
  const base = src.price;
  const priceOf = (sourceVariant: number | undefined): number => {
    if (c.pricing.mode === "set") return shiftedPrice(sourceVariant, base, c.pricing.price);
    const p = sourceVariant ?? base ?? 0;
    return Math.max(0, Math.round(c.pricing.type === "percent" ? p * (1 + c.pricing.value / 100) : p + c.pricing.value));
  };
  const stock = Math.max(0, Math.min(1_000_000, Math.floor(c.stock)));

  const variants: ProductVariantInput[] = [];
  const attributes: ProductAttribute[] = [];
  if (c.includeVariants && src.variants.length && src.options.length) {
    const seen = new Set<string>();
    for (const v of src.variants) {
      const selections: Record<string, string> = {};
      for (const o of src.options) if (v.selections[o.name] && o.values.includes(v.selections[o.name])) selections[o.name] = v.selections[o.name];
      const key = JSON.stringify(Object.entries(selections).sort());
      if (!Object.keys(selections).length || seen.has(key)) continue;
      seen.add(key);
      const price = priceOf(v.price);
      const compare = variantCompareAt(src, c.pricing, v.price, v.compareAtPrice, price);
      const image = v.image ? c.imageMap.get(v.image) : undefined;
      variants.push({
        attributeSelections: selections,
        price,
        ...(compare ? { compareAtPrice: compare } : {}),
        ...(image ? { image } : {}),
        stock: v.available === false ? 0 : stock,
        isDefault: variants.length === 0,
      });
    }
    src.options.forEach((o, i) => {
      const used = o.values.filter((val) => variants.some((v) => v.attributeSelections[o.name] === val));
      if (used.length) attributes.push({ id: `url-attr-${i + 1}`, name: o.name, type: "text", values: used });
    });
    if (variants.some((v) => v.stock === 0)) warnings.push("Options sold out on the source website were added with 0 stock.");
  }
  const hasVariants = variants.length > 0;
  const price = hasVariants ? Math.min(...variants.map((v) => v.price ?? Infinity)) : priceOf(base);
  const compareAtPrice = hasVariants
    ? undefined
    : c.pricing.mode === "set"
      ? c.pricing.compareAtPrice && c.pricing.compareAtPrice > price
        ? c.pricing.compareAtPrice
        : undefined
      : src.compareAtPrice && src.compareAtPrice > price
        ? Math.round(src.compareAtPrice)
        : undefined;

  if (src.currency && src.currency !== "PKR") warnings.push(`The source shows prices in ${src.currency}; the numbers were kept as they are - check the price.`);
  if (!c.images.length) warnings.push("No pictures were imported - add some before publishing.");

  const description = src.descriptionHtml;
  const plain = description.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return {
    input: {
      name: cleanText(c.name) || src.name,
      slug: c.slug,
      description,
      shortDescription: plain.slice(0, 160) || undefined,
      categoryIds: c.categoryId ? [c.categoryId] : [],
      tags: [],
      images: c.images,
      status: c.status,
      price,
      ...(compareAtPrice ? { compareAtPrice } : {}),
      stock: hasVariants ? variants.reduce((s, v) => s + v.stock, 0) : src.inStock === false ? 0 : stock,
      trackInventory: true,
      attributes,
      hasVariants,
      variants,
    },
    warnings,
  };
}

function variantCompareAt(src: ImportedProduct, pricing: UrlPricing, vPrice: number | undefined, vCompare: number | undefined, myPrice: number): number | undefined {
  if (pricing.mode === "set") {
    if (!pricing.compareAtPrice) return undefined;
    const shifted = shiftedPrice(vPrice, src.price, pricing.compareAtPrice);
    return shifted > myPrice ? shifted : undefined;
  }
  return vCompare && vCompare > myPrice ? Math.round(vCompare) : undefined;
}
