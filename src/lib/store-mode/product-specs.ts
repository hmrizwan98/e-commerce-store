import type { Product } from "@/types/product";

export interface ProductSpec {
  label: string;
  value: string;
}

/** A product's attributes as a "label: value" list (e.g. Year: 1994, Hours: 9,500) for
 * catalogue websites. Colour values use their label; empty attributes are skipped. */
export function productSpecs(product: Pick<Product, "attributes">): ProductSpec[] {
  const attributes = Array.isArray(product.attributes) ? product.attributes : [];
  return attributes
    .map((a) => {
      const values = (Array.isArray(a.values) ? a.values : [])
        .map((v) => (typeof v === "string" ? v : v?.label ?? ""))
        .map((v) => String(v).trim())
        .filter(Boolean);
      return { label: String(a.name ?? "").trim(), value: values.join(", ") };
    })
    .filter((s) => s.label && s.value);
}
