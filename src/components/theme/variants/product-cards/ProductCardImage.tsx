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
  fallbackAspectRatio = "1:1",
  containerClassName = "",
  children,
}: ProductCardImageProps) {
  // Default to "contain" (smart fit) so images are never cropped, while ambient backdrop
  // gracefully fills the card area without voids.
  const isCover = productCardSettings?.imageFit === "cover";
  const hasSecondary = Boolean(showSecondaryImageOnHover && secondaryImage);
  const aspectClass = aspectRatioClass(productCardSettings?.aspectRatio, fallbackAspectRatio);

  return (
    <div
      className={`relative w-full ${aspectClass} overflow-hidden bg-slate-50/90 dark:bg-slate-900/60 transition-all ${containerClassName}`}
    >
      {/* 
        Ambient blurred background fill for contain mode:
        Naturally matches the exact color tones and atmosphere of the product image,
        ensuring the full card area is covered smoothly without cropping any part of the image.
      */}
      {!isCover && (
        <div className="absolute inset-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
          <NcImage
            src={image}
            fill
            sizes="10vw"
            containerClassName="w-full h-full"
            className="object-cover w-full h-full scale-125 blur-2xl opacity-35 dark:opacity-45"
            alt=""
          />
        </div>
      )}

      {/* Main product image */}
      <NcImage
        src={image}
        fill
        sizes="(max-width: 640px) 100vw, (max-width: 1200px) 50vw, 40vw"
        containerClassName="w-full h-full relative z-[1] flex items-center justify-center"
        className={`${
          isCover
            ? "object-cover object-top w-full h-full"
            : "object-contain max-h-full max-w-full w-full h-full"
        } transition-all duration-500 ${
          hasSecondary
            ? "group-hover:opacity-0"
            : isCover
              ? "group-hover:opacity-90"
              : "group-hover:scale-102"
        }`}
        alt={name}
      />

      {/* Secondary image on hover */}
      {hasSecondary && secondaryImage && (
        <>
          {!isCover && (
            <div
              className="absolute inset-0 overflow-hidden pointer-events-none select-none opacity-0 group-hover:opacity-100 transition-opacity duration-500"
              aria-hidden="true"
            >
              <NcImage
                src={secondaryImage}
                fill
                sizes="10vw"
                containerClassName="w-full h-full"
                className="object-cover w-full h-full scale-125 blur-2xl opacity-35 dark:opacity-45"
                alt=""
              />
            </div>
          )}
          <NcImage
            src={secondaryImage}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1200px) 50vw, 40vw"
            containerClassName="absolute inset-0 w-full h-full opacity-0 group-hover:opacity-100 transition-opacity duration-500 relative z-[2] flex items-center justify-center"
            className={`${
              isCover
                ? "object-cover object-top w-full h-full"
                : "object-contain max-h-full max-w-full w-full h-full"
            }`}
            alt={name}
          />
        </>
      )}

      {/* Badges, Quick View, Wishlist, Compare overlays */}
      {children}
    </div>
  );
}

