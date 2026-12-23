"use client";

import React from "react";
import Link from "next/link";
import { getTenantHref } from "@/utils/getTenantHref";
import { useFormatMoney } from "@/lib/currency/CurrencyContext";
import { useStoreMode } from "@/lib/store-mode/StoreModeContext";
import { trackEvent } from "@/lib/analytics/track";
import { safeImageSrc } from "@/utils/safeImageSrc";
import { type ProductCardVariantProps } from "./ProductCardVariantProps";
import ProductCardImage from "./ProductCardImage";
import { productSpecs } from "@/lib/store-mode/product-specs";

/**
 * Card for catalogue (showcase) websites: photo, name, two key specs and "View details".
 * No cart, wishlist or quick-view buttons; the price shows only when the merchant turned
 * prices on (Settings -> General), otherwise nothing - the product page has the Enquire button.
 */
export default function CatalogueCard({ data, className = "", productCardSettings }: ProductCardVariantProps) {
  const formatMoney = useFormatMoney();
  const { showPrices } = useStoreMode();
  const { name, price, images = [], slug } = data;
  const image = safeImageSrc(images[0]);
  const secondaryImage = images[1] ? safeImageSrc(images[1]) : undefined;
  const showSecondary = (productCardSettings?.showSecondaryImageOnHover ?? true) && Boolean(secondaryImage);
  const specs = productSpecs(data).slice(0, 2);
  const href = getTenantHref(`/product/${slug}`);

  return (
    <div className={`group relative flex flex-col rounded-2xl overflow-hidden bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 transition-shadow hover:shadow-lg ${className}`}>
      <Link href={href as any} className="absolute inset-0 z-[1]" aria-label={name} onClick={() => trackEvent("product_click", { productId: data.id })} />
      <ProductCardImage
        image={image}
        secondaryImage={secondaryImage}
        showSecondaryImageOnHover={showSecondary}
        name={name}
        productCardSettings={{ ...productCardSettings, imageRadius: "none" }}
        fallbackAspectRatio="4:3"
      />
      <div className="flex flex-1 flex-col p-4">
        <h3 className="text-base font-semibold leading-snug text-neutral-900 dark:text-neutral-100 line-clamp-2">{name}</h3>
        {specs.length > 0 && (
          <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
            {specs.map((s) => (
              <div key={s.label} className="flex gap-1">
                <dt>{s.label}:</dt>
                <dd className="font-medium text-neutral-700 dark:text-neutral-300">{s.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="mt-auto pt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          {showPrices && price > 0 ? (
            <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{formatMoney(price)}</span>
          ) : (
            <span className="text-xs font-medium text-neutral-500 whitespace-nowrap">Price on request</span>
          )}
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-primary-6000 dark:text-primary-400 group-hover:gap-2 transition-all">
            View details <span aria-hidden>→</span>
          </span>
        </div>
      </div>
    </div>
  );
}
