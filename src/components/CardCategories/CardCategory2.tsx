import React, { FC } from "react";
import NcImage from "@/shared/NcImage/NcImage";
import { WholePicture } from "@/components/FullImageBanner";
import Link from "next/link";
import { getTenantHref } from "@/utils/getTenantHref";
import { StaticImageData } from "next/image";
import { safeImageSrc } from "@/utils/safeImageSrc";

export interface CardCategory2Props {
  className?: string;
  ratioClass?: string;
  bgClass?: string;
  featuredImage?: string | StaticImageData;
  name: string;
  desc: string;
  /** The category's own page (/category/{slug}); falls back to all products. */
  href?: string;
}

const CardCategory2: FC<CardCategory2Props> = ({
  className = "",
  ratioClass = "aspect-w-1 aspect-h-1",
  bgClass = "bg-orange-50",
  featuredImage = ".",
  name,
  desc,
  href,
}) => {
  return (
    <Link
      href={getTenantHref(href || "/collection") as any}
      className={`nc-CardCategory2 ${className}`}
      data-nc-id="CardCategory2"
    >
      <div
        className={`flex-1 relative w-full h-0 rounded-2xl overflow-hidden group ${ratioClass} ${bgClass}`}
      >
        {/* The whole picture, any shape, filling the tile (blurred copy behind it). It used to sit
            56px down (top-14, made for the template's cut-out demo PNGs), which left an empty
            band on top and shrank real photos. */}
        <div className="absolute inset-0">
          {typeof featuredImage === "string" ? (
            <WholePicture src={safeImageSrc(featuredImage)} alt={name} sizes="(max-width: 640px) 70vw, 320px" />
          ) : (
            <NcImage alt={name} containerClassName="absolute inset-0" src={featuredImage} className="object-contain" fill sizes="320px" />
          )}
        </div>
        <span className="opacity-0 group-hover:opacity-100 absolute inset-0 bg-black bg-opacity-10 transition-opacity rounded-2xl"></span>
      </div>
      <div className="mt-5 flex-1 text-center">
        <h2 className="text-base sm:text-lg text-neutral-900 dark:text-neutral-100 font-semibold">
          {name}
        </h2>
        {/* Long admin descriptions are clamped so every card in the row is the same height. */}
        <span className="mt-0.5 sm:mt-1.5 text-sm text-neutral-500 dark:text-neutral-400 line-clamp-3" title={desc}>
          {desc}
        </span>
      </div>
    </Link>
  );
};

export default CardCategory2;
