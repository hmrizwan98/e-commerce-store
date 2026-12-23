import { notFound } from "next/navigation";
import { getCurrentTenant } from "@/lib/tenant/current";
import { isCatalogueStore } from "@/lib/store-mode/store-mode";
import CatalogueProductDetail from "@/components/store-mode/CatalogueProductDetail";
import {
  getProductBySlug,
  getProductVariants,
  getRelatedProducts,
  getProductsByIds,
} from "@/lib/firebase/repositories/products";
import { getApprovedReviewsByProduct } from "@/lib/firebase/repositories/reviews";
import { getActiveThemeConfig } from "@/lib/theme/theme-repository";
import ThemeProductDetailAdapter from "@/components/theme/ThemeProductDetailAdapter";
import { getPaymentSettings, getShippingSettings, getGeneralSettings } from "@/lib/firebase/repositories/site-settings";
import ExtraPageSections from "@/components/collection/ExtraPageSections";
import { productPageSections } from "@/lib/theme/page-sections";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const product = await getProductBySlug(params.slug);
  if (!product || product.isDeleted || product.status !== "active") {
    return { title: "Product Not Found" };
  }

  const title = product.name;
  const description = product.description
    ? product.description.replace(/<[^>]*>?/gm, "").slice(0, 160)
    : `Buy ${product.name} online.`;
  const image = product.images?.[0];

  return {
    title: title,
    description: description,
    openGraph: {
      title: title,
      description: description,
      images: image ? [{ url: image }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: title,
      description: description,
      images: image ? [image] : undefined,
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: { slug: string };
}) {
  const product = await getProductBySlug(params.slug);
  if (!product) {
    notFound();
  }

  // Catalogue website (showcase, no cart): photos, specs and an Enquire panel. It needs only the
  // related products and the theme - no variants, reviews, shipping or payment reads.
  if (isCatalogueStore(await getCurrentTenant())) {
    const [related, catalogueTheme] = await Promise.all([getRelatedProducts(product), getActiveThemeConfig()]);
    return <CatalogueProductDetail product={product} relatedProducts={related} productCardSettings={catalogueTheme.productCard} />;
  }

  const [variants, relatedProducts, reviews, crossSellProducts, upsellProducts, theme, shipping, payments, general] = await Promise.all([
    getProductVariants(product.id),
    getRelatedProducts(product),
    getApprovedReviewsByProduct(product.id, 6),
    getProductsByIds(product.crossSellProductIds ?? []),
    getProductsByIds(product.upsellProductIds ?? []),
    getActiveThemeConfig(),
    getShippingSettings().catch(() => null),
    getPaymentSettings().catch(() => null),
    getGeneralSettings().catch(() => null),
  ]);
  // Real delivery / COD facts for the "Delivery & Returns" block (nothing invented).
  const storeInfo = {
    codEnabled: payments?.cod?.enabled ?? false,
    shippingFlatRate: shipping?.flatRate,
    freeShippingThreshold: shipping?.freeShippingThreshold,
    estimateDaysMin: shipping?.estimateDaysMin,
    estimateDaysMax: shipping?.estimateDaysMax,
  };

  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    image: product.images || [],
    description: product.description ? product.description.replace(/<[^>]*>?/gm, "").slice(0, 160) : product.name,
    offers: {
      "@type": "Offer",
      price: product.price,
      // The store's own currency (Settings → General), not a hardcoded one.
      priceCurrency: general?.currency || "PKR",
      availability: product.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd) }}
      />
      <ThemeProductDetailAdapter
        product={product}
        variants={variants}
        relatedProducts={relatedProducts}
        reviews={reviews}
        crossSellProducts={crossSellProducts}
        upsellProducts={upsellProducts}
        productCardSettings={theme.productCard}
        productDetailSettings={theme.productDetail}
        storeInfo={storeInfo}
      />
      {/* Built-in promo + merchant-added sections, in Customizer order (Customizer → Product page). */}
      <ExtraPageSections sections={productPageSections(theme.productDetail)} theme={theme} resolved />
    </>
  );
}
