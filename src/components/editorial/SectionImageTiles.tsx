import React from "react";
import Image from "next/image";
import Link from "next/link";
import EditorialCarousel from "./EditorialCarousel";
import EditorialHeading from "./EditorialHeading";
import { FULL_BLEED_CLASS, aspectClass, safeHref, type EditorialAspect, type HeadingAlign } from "./editorial-utils";
import type { ImageTilesLayout } from "@/types/homepage-section";

export interface EditorialTile {
  id: string;
  image: string;
  title?: string;
  subtitle?: string;
  href?: string;
  buttonText?: string;
}

export interface SectionImageTilesProps {
  heading?: string;
  subHeading?: string;
  tiles: EditorialTile[];
  layout: ImageTilesLayout;
  columns?: number;
  aspect?: EditorialAspect;
  labelStyle?: TileLabelStyle;
  fullWidth?: boolean;
  headingAlign?: HeadingAlign;
}

/** below = title under the picture; overlay = on a dark fade; pill = small white tag on the picture. */
export type TileLabelStyle = "below" | "overlay" | "pill";

/** Carousel tile widths: slightly under 1/N so the next tile peeks in. */
const SLIDE_W: Record<number, string> = {
  2: "w-[80%] sm:w-[48%] lg:w-[calc((100%-12px)/2.1)]",
  3: "w-[80%] sm:w-[46%] lg:w-[calc((100%-24px)/3.1)]",
  4: "w-[72%] sm:w-[42%] lg:w-[calc((100%-36px)/4.2)]",
  5: "w-[64%] sm:w-[36%] lg:w-[calc((100%-48px)/5.2)]",
};

const GRID_COLS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-2 md:grid-cols-3",
  4: "grid-cols-2 md:grid-cols-4",
  5: "grid-cols-2 md:grid-cols-3 lg:grid-cols-5",
  6: "grid-cols-2 md:grid-cols-3 lg:grid-cols-6",
};

function Tile({
  tile,
  labelStyle,
  frameClass,
  sizes,
}: {
  tile: EditorialTile;
  labelStyle: TileLabelStyle;
  frameClass: string;
  sizes: string;
}) {
  const href = safeHref(tile.href);
  const hasLabel = Boolean(tile.title || tile.subtitle || tile.buttonText);
  const inner = (
    <>
      <div className={`relative overflow-hidden bg-slate-100 dark:bg-slate-800 ${frameClass}`}>
        <Image
          src={tile.image}
          alt={tile.title || "Collection"}
          fill
          sizes={sizes}
          className="object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.04]"
        />
        {labelStyle === "overlay" && hasLabel && (
          <>
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/5 to-transparent" aria-hidden />
            <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6 text-white">
              {tile.title && <h3 className="text-lg sm:text-2xl leading-tight text-white">{tile.title}</h3>}
              {tile.subtitle && <p className="mt-1 text-xs sm:text-sm text-white/90">{tile.subtitle}</p>}
              {tile.buttonText && href && (
                <span className="inline-block mt-3 text-[11px] sm:text-xs font-semibold uppercase tracking-[0.2em] border-b border-white pb-0.5">
                  {tile.buttonText}
                </span>
              )}
            </div>
          </>
        )}
        {labelStyle === "pill" && tile.title && (
          <span className="absolute bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-[1] max-w-[85%] truncate rounded-full bg-white/90 backdrop-blur-sm px-4 py-1.5 text-xs sm:text-sm text-slate-900 shadow-sm">
            {tile.title}
          </span>
        )}
      </div>
      {labelStyle === "below" && hasLabel && (
        <div className="pt-3 text-center">
          {tile.title && (
            <h3 className="text-sm sm:text-base font-semibold uppercase tracking-[0.12em] text-[var(--heading,#111827)]">
              {tile.title}
            </h3>
          )}
          {tile.subtitle && <p className="mt-1 text-xs sm:text-sm text-[var(--muted,#64748b)]">{tile.subtitle}</p>}
          {tile.buttonText && href && (
            <span className="inline-block mt-2 text-[11px] font-semibold uppercase tracking-[0.2em] border-b border-current pb-0.5 text-[var(--heading,#111827)]">
              {tile.buttonText}
            </span>
          )}
        </div>
      )}
    </>
  );
  return href ? (
    <Link href={href as any} className="group block h-full">
      {inner}
    </Link>
  ) : (
    <div className="group h-full">{inner}</div>
  );
}

/**
 * Big picture tiles (collections, edits, lookbook shots) for image-led homepages.
 * Layouts: "grid" (equal tiles), "mosaic" (one large tile + smaller ones), "carousel" (swipe row).
 * Tiles without an image are skipped; no tiles -> no section.
 */
export default function SectionImageTiles({
  heading,
  subHeading,
  tiles,
  layout,
  columns,
  aspect = "portrait",
  labelStyle = "below",
  fullWidth = false,
  headingAlign = "center",
}: SectionImageTilesProps) {
  if (!tiles.length) return null;
  const frame = aspectClass(aspect);

  let body: React.ReactNode;
  if (layout === "mosaic" && tiles.length >= 3) {
    // Mosaic tiles have different heights, so labels always sit on the picture here.
    const [first, ...rest] = tiles;
    const small = tiles.length <= 3 ? rest.slice(0, 2) : rest.slice(0, 4);
    const wide = small.length === 4;
    body = (
      <div className={`grid gap-3 sm:gap-4 grid-cols-2 ${wide ? "md:grid-cols-4" : "md:grid-cols-2"}`}>
        <div className={`col-span-2 ${wide ? "md:row-span-2" : "md:col-span-1 md:row-span-2"}`}>
          <Tile tile={first} labelStyle="overlay" frameClass={`${frame} md:aspect-auto md:h-full`} sizes="(max-width: 768px) 100vw, 50vw" />
        </div>
        {small.map((t) => (
          <Tile key={t.id} tile={t} labelStyle="overlay" frameClass={frame} sizes="(max-width: 768px) 50vw, 25vw" />
        ))}
      </div>
    );
  } else if (layout === "carousel") {
    const perView = SLIDE_W[columns ?? 3] ? (columns ?? 3) : 3;
    body = (
      <EditorialCarousel label={heading || "Collections"} className={`gap-2 sm:gap-3 ${fullWidth ? "" : "-mx-4 px-4 sm:mx-0 sm:px-0"}`}>
        {tiles.map((t) => (
          <div key={t.id} className={`snap-start shrink-0 ${SLIDE_W[perView]}`}>
            <Tile tile={t} labelStyle={labelStyle} frameClass={frame} sizes={`(max-width: 640px) 80vw, (max-width: 1024px) 46vw, ${Math.round(100 / perView)}vw`} />
          </div>
        ))}
      </EditorialCarousel>
    );
  } else {
    const cols = Math.min(6, Math.max(1, columns ?? Math.min(tiles.length, 4)));
    body = (
      <div className={`grid ${fullWidth ? "gap-2 sm:gap-3" : "gap-3 sm:gap-4"} ${GRID_COLS[cols]}`}>
        {tiles.map((t) => (
          <Tile key={t.id} tile={t} labelStyle={labelStyle} frameClass={frame} sizes={`(max-width: 768px) 50vw, ${Math.round(100 / cols)}vw`} />
        ))}
      </div>
    );
  }

  return (
    <section className={`nc-SectionImageTiles ${fullWidth ? FULL_BLEED_CLASS : ""}`}>
      <EditorialHeading heading={heading} subHeading={subHeading} align={headingAlign} inset={fullWidth} />
      {body}
    </section>
  );
}
