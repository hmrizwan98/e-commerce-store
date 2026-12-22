import React from "react";
import Link from "next/link";
import ThemeProductCardAdapter from "@/components/theme/ThemeProductCardAdapter";
import EditorialCarousel from "./EditorialCarousel";
import EditorialHeading from "./EditorialHeading";
import { FULL_BLEED_CLASS, safeHref, type EditorialAspect, type HeadingAlign } from "./editorial-utils";
import type { Product } from "@/types/product";
import type { ProductCardThemeConfig } from "@/lib/theme/theme-types";
import type { ProductGridLayout } from "@/types/homepage-section";

export interface SectionProductGridProps {
  heading?: string;
  subHeading?: string;
  products: Product[];
  columns?: number;
  aspect?: EditorialAspect;
  productCardSettings?: ProductCardThemeConfig;
  viewAllText?: string;
  viewAllHref?: string;
  /** "grid" (rows of cards) or "carousel" (one swipe row with arrows). */
  layout?: ProductGridLayout;
  /** Run edge to edge instead of inside the page container. */
  fullWidth?: boolean;
  headingAlign?: HeadingAlign;
}

const COLS: Record<number, string> = {
  2: "grid-cols-2",
  3: "grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
  5: "grid-cols-2 md:grid-cols-3 lg:grid-cols-5",
};

/** Carousel card widths: a bit less than 1/N so the next card peeks in (shows it scrolls). */
const SLIDE_W: Record<number, string> = {
  2: "w-[78%] sm:w-[48%] lg:w-[calc((100%-12px)/2.1)]",
  3: "w-[72%] sm:w-[42%] lg:w-[calc((100%-24px)/3.15)]",
  4: "w-[66%] sm:w-[40%] lg:w-[calc((100%-36px)/4.2)]",
  5: "w-[60%] sm:w-[34%] lg:w-[calc((100%-48px)/5.2)]",
};

const ASPECT_TO_CARD: Record<EditorialAspect, NonNullable<ProductCardThemeConfig["aspectRatio"]>> = {
  portrait: "2:3",
  square: "1:1",
  landscape: "4:3",
};

/**
 * Large product pictures - the "featured collection" block of fashion stores. Uses the store's
 * own product card style; only the picture shape is set here (tall 2:3 by default) and the
 * second photo shows on hover. Grid or a swipe carousel; inside the container or full width.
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
  layout = "grid",
  fullWidth = false,
  headingAlign = "center",
}: SectionProductGridProps) {
  if (!products.length) return null;
  const wanted = COLS[columns] ? columns : 4;
  const cardSettings: ProductCardThemeConfig = {
    ...(productCardSettings ?? {}),
    aspectRatio: ASPECT_TO_CARD[aspect] ?? "2:3",
    showSecondaryImageOnHover: productCardSettings?.showSecondaryImageOnHover ?? true,
  } as ProductCardThemeConfig;
  const moreHref = viewAllText ? safeHref(viewAllHref) ?? "/collection" : undefined;
  // Full width: tight gutters like a lookbook; contained: the original roomier spacing.
  const gapX = fullWidth ? "gap-x-2 sm:gap-x-3" : "gap-x-3 sm:gap-x-5";

  let body: React.ReactNode;
  if (layout === "carousel") {
    body = (
      <EditorialCarousel label={heading || "Products"} className="gap-2 sm:gap-3">
        {products.map((p) => (
          <div key={p.id} className={`snap-start shrink-0 ${SLIDE_W[wanted]}`}>
            <ThemeProductCardAdapter data={p} productCardSettings={cardSettings} />
          </div>
        ))}
      </EditorialCarousel>
    );
  } else {
    // Fewer products than columns (e.g. 2 in a 4-column grid): keep the same card size and
    // centre them, instead of leaving a gap on the right.
    const used = Math.max(2, Math.min(wanted, products.length));
    const narrowStyle = used < wanted ? { maxWidth: `${(used / wanted) * 100}%` } : undefined;
    body = (
      <div
        className={`grid ${gapX} gap-y-8 sm:gap-y-10 mx-auto ${COLS[used]} ${narrowStyle ? "lg:max-w-[var(--grid-narrow)]" : ""}`}
        style={narrowStyle ? ({ "--grid-narrow": narrowStyle.maxWidth } as React.CSSProperties) : undefined}
      >
        {products.map((p) => (
          <ThemeProductCardAdapter key={p.id} data={p} productCardSettings={cardSettings} />
        ))}
      </div>
    );
  }

  return (
    <section className={`nc-SectionProductGrid ${fullWidth ? FULL_BLEED_CLASS : ""}`}>
      <EditorialHeading heading={heading} subHeading={subHeading} align={headingAlign} inset={fullWidth} />
      {body}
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
