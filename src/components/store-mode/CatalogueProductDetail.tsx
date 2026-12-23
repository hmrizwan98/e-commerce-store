"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import ProductGallery from "@/components/theme/variants/product-detail/ProductGallery";
import ThemeProductCardAdapter from "@/components/theme/ThemeProductCardAdapter";
import ContactForm from "@/app/contact/ContactForm";
import { useFormatMoney } from "@/lib/currency/CurrencyContext";
import { useStoreMode } from "@/lib/store-mode/StoreModeContext";
import { productSpecs } from "@/lib/store-mode/product-specs";
import { getTenantHref } from "@/utils/getTenantHref";
import { safeImageSrc } from "@/utils/safeImageSrc";
import type { Product } from "@/types/product";
import type { ProductCardThemeConfig } from "@/lib/theme/theme-types";

export interface CatalogueProductDetailProps {
  product: Product;
  relatedProducts: Product[];
  productCardSettings?: ProductCardThemeConfig;
}

/**
 * Product page for catalogue (showcase) websites: photos, specifications and an Enquire panel
 * (WhatsApp / call / message) instead of the cart. The message form saves to Admin -> Messages.
 */
export default function CatalogueProductDetail({ product, relatedProducts, productCardSettings }: CatalogueProductDetailProps) {
  const formatMoney = useFormatMoney();
  const { showPrices, whatsappNumber, phone } = useStoreMode();
  const images = useMemo(
    () => Array.from(new Set((product.images ?? []).map((i) => safeImageSrc(i)).filter(Boolean))) as string[],
    [product.images]
  );
  const specs = productSpecs(product);
  // Same link on server and client (no hydration mismatch); the page URL is added on click.
  const waLink = (pageUrl?: string) =>
    `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
      `Hi, I'm interested in ${product.name}${pageUrl ? ` (${pageUrl})` : ""}. Please share the details.`
    )}`;
  const waHref = whatsappNumber ? waLink() : null;
  const telHref = phone ? `tel:${phone.replace(/[^\d+]/g, "")}` : null;
  const description = product.description ?? "";
  const isHtml = /<[a-z][\s\S]*>/i.test(description);

  return (
    <main className="container py-8 lg:py-14">
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-neutral-500">
        <Link href={getTenantHref("/") as any} className="hover:text-neutral-900 dark:hover:text-neutral-100">Home</Link>
        <span className="mx-2">/</span>
        <Link href={getTenantHref("/collection") as any} className="hover:text-neutral-900 dark:hover:text-neutral-100">Products</Link>
        <span className="mx-2">/</span>
        <span className="text-neutral-800 dark:text-neutral-200">{product.name}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
        <div>
          {images.length > 0 ? (
            <ProductGallery
              activeImage={images[0]}
              thumbnails={images}
              images={images}
              alt={product.name}
              clickable
              layout="thumbnails"
              autoplayMs={0}
            />
          ) : (
            <div className="aspect-[4/3] rounded-2xl bg-neutral-100 dark:bg-neutral-800" />
          )}
        </div>

        <div className="lg:pt-2">
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-50">{product.name}</h1>
          <p className="mt-3 text-lg font-medium text-neutral-700 dark:text-neutral-300">
            {showPrices && product.price > 0 ? formatMoney(product.price) : "Price on request"}
          </p>

          {specs.length > 0 && (
            <div className="mt-8">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">Specifications</h2>
              <dl className="mt-3 divide-y divide-neutral-200 dark:divide-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                {specs.map((s) => (
                  <div key={s.label} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 px-4 py-3 text-sm odd:bg-neutral-50/70 dark:odd:bg-neutral-900/50">
                    <dt className="text-neutral-500 dark:text-neutral-400">{s.label}</dt>
                    <dd className="font-medium text-neutral-900 dark:text-neutral-100">{s.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          <div className="mt-8 rounded-2xl bg-neutral-900 dark:bg-neutral-800 p-6 text-white">
            <h2 className="text-lg font-semibold">Interested in this?</h2>
            <p className="mt-1 text-sm text-neutral-300">Ask us for the price, availability or more photos.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              {waHref && (
                <a href={waHref} onClick={(e) => { e.currentTarget.href = waLink(window.location.href); }} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full bg-[#25D366] px-5 py-3 text-sm font-semibold text-white hover:opacity-90">
                  WhatsApp us
                </a>
              )}
              {telHref && (
                <a href={telHref} className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-neutral-900 hover:bg-neutral-100">
                  Call {phone}
                </a>
              )}
              <a href="#enquiry" className="inline-flex items-center gap-2 rounded-full border border-white/40 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10">
                Send a message
              </a>
            </div>
          </div>
        </div>
      </div>

      {description && (
        <section className="mt-14 max-w-3xl">
          <h2 className="text-2xl font-semibold text-neutral-900 dark:text-neutral-50">Description</h2>
          {isHtml ? (
            <div className="prose prose-neutral dark:prose-invert mt-4 max-w-none" dangerouslySetInnerHTML={{ __html: description }} />
          ) : (
            <p className="mt-4 whitespace-pre-line text-neutral-700 dark:text-neutral-300 leading-relaxed">{description}</p>
          )}
        </section>
      )}

      <section id="enquiry" className="mt-14 scroll-mt-24 grid gap-8 rounded-3xl border border-neutral-200 dark:border-neutral-800 p-6 sm:p-10 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <h2 className="text-2xl font-semibold text-neutral-900 dark:text-neutral-50">Send an enquiry</h2>
          <p className="mt-2 text-neutral-600 dark:text-neutral-400">
            Tell us what you need about <strong>{product.name}</strong>. We usually reply within one working day.
          </p>
        </div>
        <ContactForm subjectLine={`Enquiry about: ${product.name} (/product/${product.slug})`} withPhone submitLabel="Send enquiry" />
      </section>

      {relatedProducts.length > 0 && (
        <section className="mt-16">
          <h2 className="text-2xl font-semibold text-neutral-900 dark:text-neutral-50">Related products</h2>
          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {relatedProducts.slice(0, 4).map((p) => (
              <ThemeProductCardAdapter key={p.id} data={p} productCardSettings={productCardSettings} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
