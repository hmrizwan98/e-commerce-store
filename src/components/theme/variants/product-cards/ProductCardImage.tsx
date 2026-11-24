"use client";

import React from "react";
import NcImage from "@/shared/NcImage/NcImage";
import { aspectRatioClass } from "./ProductCardVariantProps";
import type { ProductCardThemeConfig } from "@/lib/theme/theme-types";

export interface ProductCardImageProps {
  image: string;
  secondaryImage?: string;
  showSecondaryImageOnHover?: boolean;
  name: string;
  productCardSettings?: ProductCardThemeConfig;
  fallbackAspectRatio?: ProductCardThemeConfig["aspectRatio"];
  containerClassName?: string;
  children?: React.ReactNode;
}

export default function ProductCardImage({
  image,
  secondaryImage,
  showSecondaryImageOnHover = false,
  name,
  productCardSettings,
  fallbackAspectRatio = "3:4",
  containerClassName = "",
  children,
}: ProductCardImageProps) {
  // Default to "cover" with object-top:
  // - Anchored to the top (object-top) ensures model heads, faces, hijabs, and top text/banners (e.g. "ABAYA")
  //   are NEVER cropped or cut off.
  // - Fully covers the card width and height, eliminating ugly side pillar gaps, letterboxing, or blur halos.
  const isContain = productCardSettings?.imageFit === "contain";
  const hasSecondary = Boolean(showSecondaryImageOnHover && secondaryImage);
  const aspectClass = aspectRatioClass(productCardSettings?.aspectRatio, fallbackAspectRatio);

  const imgFitClass = isContain
    ? "object-contain object-center w-full h-full"
    : "object-cover object-top w-full h-full";

  return (
    <div
      className={`relative w-full ${aspectClass} overflow-hidden bg-slate-100 dark:bg-slate-800/60 ${containerClassName}`}
    >
      {/* Primary Product Image */}
      <div className="absolute inset-0 w-full h-full">
        <NcImage
          src={image}
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 1200px) 50vw, 40vw"
          containerClassName="w-full h-full relative"
          className={`${imgFitClass} transition-opacity duration-300 ease-in-out ${
            hasSecondary ? "group-hover:opacity-0" : "group-hover:scale-105"
          }`}
          alt={name}
        />
      </div>

      {/* Secondary Image on Hover: 100% sharp, perfectly aligned, no blur */}
      {hasSecondary && secondaryImage && (
        <div className="absolute inset-0 w-full h-full opacity-0 group-hover:opacity-100 transition-opacity duration-300 ease-in-out pointer-events-none">
          <NcImage
            src={secondaryImage}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1200px) 50vw, 40vw"
            containerClassName="w-full h-full relative"
            className={`${imgFitClass}`}
            alt={name}
          />
        </div>
      )}

      {/* Overlays: Badges, Wishlist, Compare, Quick View */}
      {children}
    </div>
  );
}
