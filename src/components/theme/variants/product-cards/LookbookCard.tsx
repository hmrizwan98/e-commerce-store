"use client";

import React, { useState } from "react";
import Link from "next/link";
import { getTenantHref } from "@/utils/getTenantHref";
import BagIcon from "@/components/BagIcon";
import LikeButton from "@/components/LikeButton";
import { useCardAddToBag } from "@/components/AddToBagToast";
import { useFormatMoney } from "@/lib/currency/CurrencyContext";
import { trackEvent } from "@/lib/analytics/track";
import { safeImageSrc } from "@/utils/safeImageSrc";
import { type ProductCardVariantProps } from "./ProductCardVariantProps";
import ProductCardImage from "./ProductCardImage";

/**
 * "Lookbook" card for fashion stores: the model photo is the whole card (no frame, no
 * rounded corners), the second photo shows on hover, and below it only the name (in the
 * store's heading font) and the price. A small round bag button adds to cart; when the
 * product has sizes it opens a size row on the photo instead.
 */
export default function LookbookCard({ data, className = "", productCardSettings }: ProductCardVariantProps) {
  const addToBag = useCardAddToBag();
  const formatMoney = useFormatMoney();
  const [pickSize, setPickSize] = useState(false);
  const { name, price, compareAtPrice, images = [], slug } = data;
  const image = safeImageSrc(images[0]);
  const secondaryImage = images[1] ? safeImageSrc(images[1]) : undefined;
  const showSecondary = (productCardSettings?.showSecondaryImageOnHover ?? true) && Boolean(secondaryImage);
  const showQuickAdd = productCardSettings?.showQuickAdd ?? true;
  const showWishlist = productCardSettings?.showWishlist ?? false;
  const showDiscount = productCardSettings?.showDiscountBadge ?? true;

  const attributes = Array.isArray(data.attributes) ? data.attributes : [];
  const sizeAttribute = attributes.find((a) => a.type === "text" && a.name?.toLowerCase() === "size");
  const sizes = ((sizeAttribute?.values as string[] | undefined) ?? []).filter((s) => typeof s === "string" && s);
  const onSale = typeof compareAtPrice === "number" && compareAtPrice > price;
  const percentOff = onSale ? Math.round(((compareAtPrice! - price) / compareAtPrice!) * 100) : 0;
  const href = getTenantHref(`/product/${slug}`);

  return (
    <div className={`group relative flex flex-col ${className}`}>
      <Link href={href as any} className="absolute inset-0 z-[1]" aria-label={name} onClick={() => trackEvent("product_click", { productId: data.id })} />

      <ProductCardImage
        image={image}
        secondaryImage={secondaryImage}
        showSecondaryImageOnHover={showSecondary}
        name={name}
        productCardSettings={productCardSettings}
        fallbackAspectRatio="2:3"
      >
        {/* Lookbook stays quiet: only a sale tag, no "new"/"hot" labels on every photo. */}
        {onSale && showDiscount && (
          <span className="absolute top-3 start-3 z-[2] bg-white/95 text-slate-900 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em]">
            {percentOff}% off
          </span>
        )}
        {showWishlist && (
          <div className="absolute top-3 end-3 z-[2]">
            <LikeButton productId={data.id} />
          </div>
        )}

        {showQuickAdd && (
          <>
            {pickSize && sizes.length > 0 && (
              <div className="absolute inset-x-0 bottom-0 z-[3] bg-white/95 backdrop-blur-sm px-3 py-3">
                <p className="text-[10px] uppercase tracking-[0.16em] text-slate-500 mb-2 text-center">Select size</p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {sizes.map((size) => (
                    <button
                      key={size}
                      type="button"
                      className="min-w-[2.25rem] h-9 px-2 border border-slate-300 text-xs font-medium text-slate-900 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors"
                      onClick={(e) => {
                        e.preventDefault();
                        addToBag(data, { size, source: e.currentTarget });
                        setPickSize(false);
                      }}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button
              type="button"
              aria-label={sizes.length ? `Choose a size for ${name}` : `Add ${name} to bag`}
              className={`absolute bottom-3 end-3 z-[2] w-10 h-10 rounded-full bg-white text-slate-900 shadow-md flex items-center justify-center hover:bg-slate-900 hover:text-white transition-all sm:opacity-0 sm:translate-y-1 sm:group-hover:opacity-100 sm:group-hover:translate-y-0 focus-visible:opacity-100 ${
                pickSize ? "hidden" : ""
              }`}
              onClick={(e) => {
                e.preventDefault();
                if (sizes.length) setPickSize(true);
                else addToBag(data, { source: e.currentTarget });
              }}
            >
              <BagIcon className="w-4 h-4" />
            </button>
          </>
        )}
      </ProductCardImage>

      <div className="pt-3 pb-1 px-0.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h3 className="text-[15px] sm:text-base leading-snug text-[var(--heading,#111827)] line-clamp-1 min-w-0">
          {name}
        </h3>
        <p className="text-[13px] sm:text-sm text-[var(--heading,#111827)] whitespace-nowrap">
          {formatMoney(price)}
          {onSale && <span className="ms-2 text-[var(--muted,#64748b)] line-through">{formatMoney(compareAtPrice!)}</span>}
        </p>
      </div>
    </div>
  );
}
