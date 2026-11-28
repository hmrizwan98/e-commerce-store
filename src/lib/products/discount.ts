/**
 * Discount callouts ("18% OFF" badge, "Save Rs 17" pill). The percentage is always calculated
 * from Price vs Compare-at price; whether it is SHOWN is the merchant's choice:
 * - store-wide: Customizer → Product Cards → "Discount badge" / "Savings amount" (default on);
 * - per product: Admin → Products → "Hide discount badge" (hides both callouts for that product;
 *   the struck-through compare-at price still shows).
 */
export interface DiscountDisplaySettings {
  showDiscountBadge?: boolean;
  showSavings?: boolean;
}

export function discountPercent(price: number | undefined, compareAtPrice: number | undefined | null): number | null {
  if (!compareAtPrice || !price || compareAtPrice <= price) return null;
  const pct = Math.round(((compareAtPrice - price) / compareAtPrice) * 100);
  return pct > 0 ? pct : null;
}

export function savingsAmount(price: number | undefined, compareAtPrice: number | undefined | null): number | null {
  return compareAtPrice && price !== undefined && compareAtPrice > price ? compareAtPrice - price : null;
}

export function shouldShowDiscountBadge(product: { hideDiscountBadge?: boolean }, settings?: DiscountDisplaySettings | null): boolean {
  return settings?.showDiscountBadge !== false && product.hideDiscountBadge !== true;
}

export function shouldShowSavings(product: { hideDiscountBadge?: boolean }, settings?: DiscountDisplaySettings | null): boolean {
  return settings?.showSavings !== false && product.hideDiscountBadge !== true;
}
