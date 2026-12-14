"use client";

import React from "react";
import type { Product, ProductVariant, ProductAttribute } from "@/types/product";

export interface SizeGridProps {
  product: Product;
  variants: ProductVariant[];
  sizeAttribute: ProductAttribute;
  sizeSelected?: string;
  selectAttribute: (name: string, value: string) => void;
}

/**
 * Size picker - same pill style as the other options (AttributeSwatches), so a product page
 * reads as one set of controls. Each pill is as wide as its label: the old fixed 5/7-column
 * grid squeezed "Medium" / "Extra Large" and clipped them, and forced UPPERCASE on top.
 * Real per-size stock check via the same `variants` array the PDP already fetched - never a
 * second stock source. A sold-out size stays visible (so the shopper knows it exists) but is
 * struck through and can't be picked.
 */
export default function SizeGrid({ product, variants, sizeAttribute, sizeSelected, selectAttribute }: SizeGridProps) {
  const heading = sizeAttribute.name?.trim() || "Size";
  return (
    <div>
      <p className="text-sm text-[var(--muted,#64748b)]">
        {heading}
        {sizeSelected && <span className="ml-1.5 font-semibold text-[var(--heading,#0f172a)]">{sizeSelected}</span>}
      </p>
      <div className="flex flex-wrap gap-2.5 mt-3" role="radiogroup" aria-label={heading}>
        {sizeAttribute.values.map((value, index) => {
          const size = typeof value === "string" ? value : value.label;
          const isActive = size === sizeSelected;
          const soldOut =
            product.hasVariants && !variants.some((v) => v.attributeSelections[sizeAttribute.name] === size && v.stock > 0);
          return (
            <button
              key={index}
              type="button"
              role="radio"
              aria-checked={isActive}
              aria-disabled={soldOut || undefined}
              disabled={soldOut}
              title={soldOut ? `${size} - sold out` : size}
              onClick={() => selectAttribute(sizeAttribute.name, size)}
              className={`min-w-[3rem] px-4 py-2 rounded-full border text-sm whitespace-nowrap transition ${
                soldOut
                  ? "border-dashed border-[var(--border,#e2e8f0)] text-[var(--muted,#64748b)] opacity-50 line-through cursor-not-allowed"
                  : isActive
                  ? "bg-[var(--heading,#0f172a)] border-[var(--heading,#0f172a)] text-[var(--background,#fff)]"
                  : "border-[var(--border,#e2e8f0)] text-[var(--heading,#0f172a)] hover:border-[var(--heading,#0f172a)]"
              }`}
            >
              {size}
            </button>
          );
        })}
      </div>
    </div>
  );
}
