/**
 * Customer-facing delivery wording, built ONLY from Settings → Shipping.
 * Shared by the product page ("Delivery & Returns" block) and the admin Shipping tab's
 * live preview, so the admin sees exactly the sentence their customers will read.
 * The wording mirrors src/lib/checkout/totals.ts: shipping is free when
 * subtotal >= freeShippingThreshold, otherwise flatRate is charged.
 */
export interface DeliveryTextInput {
  flatRate?: number;
  freeShippingThreshold?: number;
  estimateDaysMin?: number;
  estimateDaysMax?: number;
}

const pos = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/** "Free on orders of Rs 3,000 or more, otherwise Rs 250" / "Rs 250 per order" / "Free delivery". */
export function describeDeliveryCharge(input: DeliveryTextInput, formatMoney: (n: number) => string): string | null {
  const { flatRate, freeShippingThreshold } = input;
  if (pos(freeShippingThreshold)) {
    return pos(flatRate)
      ? `Free on orders of ${formatMoney(freeShippingThreshold)} or more, otherwise ${formatMoney(flatRate)}`
      : "Free delivery";
  }
  if (typeof flatRate === "number" && Number.isFinite(flatRate)) {
    return flatRate > 0 ? `${formatMoney(flatRate)} per order` : "Free delivery";
  }
  return null;
}

/** "2–4 business days" / "3 business days"; null when nothing (or nonsense) is set. */
export function describeDeliveryTime(input: DeliveryTextInput): string | null {
  const min = pos(input.estimateDaysMin) ? Math.round(input.estimateDaysMin) : undefined;
  const max = pos(input.estimateDaysMax) ? Math.round(input.estimateDaysMax) : undefined;
  const unit = (n: number) => (n === 1 ? "business day" : "business days");
  if (min && max) {
    if (max < min) return null;
    return min === max ? `${min} ${unit(min)}` : `${min}–${max} business days`;
  }
  if (min) return `${min}+ business days`;
  if (max) return `Within ${max} ${unit(max)}`;
  return null;
}
