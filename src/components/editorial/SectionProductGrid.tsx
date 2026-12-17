import React from "react";
import Link from "next/link";
import ThemeProductCardAdapter from "@/components/theme/ThemeProductCardAdapter";
import { safeHref, type EditorialAspect } from "./editorial-utils";
import type { Product } from "@/types/product";
import type { ProductCardThemeConfig } from "@/lib/theme/theme-types";

export interface SectionProductGridProps {
  heading?: string;
  subHeading?: string;
  products: Product[];
  columns?: number;
  aspect?: EditorialAspect;
  productCardSettings?: ProductCardThemeConfig;
  viewAllText?: string;
  viewAllHref?: string;
}

const COLS: Record<number, string> = {
  2: "grid-cols-2",
  3: "grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
};

const ASPECT_TO_CARD: Record<EditorialAspect, NonNullable<ProductCardThemeConfig["aspectRatio"]>> = {
  portrait: "2:3",
  square: "1:1",
  landscape: "4:3",
};

/**
 * A plain (non-slider) grid of large product pictures - the "featured collection" block of
 * fashion stores. Uses the store's own product card style, only the picture shape is set here
 * (tall 2:3 by default) and the second photo shows on hover.
 */
export default function SectionProductGrid({
  heading,
  subHeading,
  products,
  columns = 4,
  aspect = "portrait",
  productCardSettings,
  viewAllText,
  viewAllHref,
}: SectionProductGridProps) {
  if (!products.length) return null;
  const wanted = COLS[columns] ? columns : 4;
  // Fewer products than columns (e.g. 2 in a 4-column grid): keep the same card size and
  // centre them, instead of leaving a gap on the right.
  const used = Math.max(2, Math.min(wanted, products.length));
  const cols = COLS[used];
  const narrowStyle = used < wanted ? { maxWidth: `${(used / wanted) * 100}%` } : undefined;
  const cardSettings: ProductCardThemeConfig = {
    ...(productCardSettings ?? {}),
    aspectRatio: ASPECT_TO_CARD[aspect] ?? "2:3",
    showSecondaryImageOnHover: productCardSettings?.showSecondaryImageOnHover ?? true,
  } as ProductCardThemeConfig;
  const moreHref = viewAllText ? safeHref(viewAllHref) ?? "/collection" : undefined;

  return (
    <section className="nc-SectionProductGrid">
      {(heading || subHeading) && (
        <div className="mb-8 lg:mb-10 text-center">
          {heading && <h2 className="text-2xl sm:text-3xl lg:text-4xl text-[var(--heading,#111827)]">{heading}</h2>}
          {subHeading && <p className="mt-2 text-sm sm:text-base text-[var(--muted,#64748b)]">{subHeading}</p>}
        </div>
      )}
      <div className={`grid gap-x-3 gap-y-8 sm:gap-x-5 sm:gap-y-10 mx-auto ${cols} ${narrowStyle ? "lg:max-w-[var(--grid-narrow)]" : ""}`} style={narrowStyle ? ({ "--grid-narrow": narrowStyle.maxWidth } as React.CSSProperties) : undefined}>
        {products.map((p) => (
          <ThemeProductCardAdapter key={p.id} data={p} productCardSettings={cardSettings} />
        ))}
      </div>
      {moreHref && (
        <div className="mt-10 flex justify-center">
          <Link
            href={moreHref as any}
            className="inline-flex items-center justify-center px-8 py-3 text-xs sm:text-sm font-semibold uppercase tracking-[0.18em] border border-[var(--heading,#111827)] text-[var(--heading,#111827)] hover:bg-[var(--heading,#111827)] hover:text-[var(--background,#fff)] transition-colors"
          >
            {viewAllText}
          </Link>
        </div>
      )}
    </section>
  );
}
