/**
 * PostEx Pakistan Courier Integration
 * Docs: https://merchant.postex.pk (merchant portal → API section)
 *
 * Base URL is provided by PostEx in the merchant portal after account creation.
 * Auth: Bearer token in the `token` header.
 */
import "server-only";
import type { Order } from "@/types/order";

export interface PostexSettings {
  apiToken: string;
  pickupAddress?: string;
  originCity?: string;
  /** Override if PostEx assigns a different base URL in the merchant portal. */
  baseUrl?: string;
}

export interface PostexBookingResult {
  success: boolean;
  trackingNumber?: string;
  error?: string;
}

export interface PostexTrackingEvent {
  status: string;
  description: string;
  timestamp: string;
  location?: string;
}

export interface PostexTrackingResult {
  success: boolean;
  status?: string;
  events?: PostexTrackingEvent[];
  error?: string;
}

function postexBase(settings: PostexSettings) {
  return (settings.baseUrl ?? "https://api.postex.pk").replace(/\/$/, "");
}

function headers(settings: PostexSettings) {
  return {
    "Content-Type": "application/json",
    token: settings.apiToken,
  };
}

function summarizeItems(order: Order): string {
  return order.items.map((i) => `${i.name} x${i.quantity}`).join(", ").slice(0, 200);
}

/**
 * Book a shipment with PostEx.
 * Returns the PostEx tracking number (tn) on success.
 */
export async function postexBookShipment(
  order: Order,
  settings: PostexSettings
): Promise<PostexBookingResult> {
  const payload = {
    orderRefNumber: order.orderNumber,
    orderType: 1,                                    // 1 = Normal
    paymentMode: order.paymentMethod === "cod" ? 1 : 2, // 1=COD, 2=Prepaid
    customerName: order.shippingAddress.fullName,
    customerPhone: order.shippingAddress.phone,
    deliveryAddress: [order.shippingAddress.line1, order.shippingAddress.line2].filter(Boolean).join(", "),
    cityName: order.shippingAddress.city,
    invoicePayment: order.total,
    invoiceDiscount: 0,
    totalWeight: 0.5,
    description: summarizeItems(order),
    ...(settings.pickupAddress ? { pickupAddress: settings.pickupAddress } : {}),
  };

  try {
    const res = await fetch(`${postexBase(settings)}/v3/create-order`, {
      method: "POST",
      headers: headers(settings),
      body: JSON.stringify(payload),
    });
    const json = await res.json() as any;
    if (res.ok && json?.dist?.trackingNumber) {
      return { success: true, trackingNumber: String(json.dist.trackingNumber) };
    }
    const errMsg = json?.message ?? json?.error ?? `HTTP ${res.status}`;
    return { success: false, error: `PostEx: ${errMsg}` };
  } catch (err: any) {
    return { success: false, error: `PostEx network error: ${err?.message ?? "unknown"}` };
  }
}

/**
 * Track a PostEx shipment by tracking number.
 */
export async function postexTrackShipment(
  trackingNumber: string,
  settings: PostexSettings
): Promise<PostexTrackingResult> {
  try {
    const res = await fetch(`${postexBase(settings)}/v1/track-order/${trackingNumber}`, {
      headers: headers(settings),
    });
    const json = await res.json() as any;
    if (res.ok && json?.dist) {
      const dist = json.dist;
      return {
        success: true,
        status: dist.orderStatus ?? dist.status,
        events: Array.isArray(dist.trackingHistory)
          ? dist.trackingHistory.map((e: any) => ({
              status: e.status ?? "",
              description: e.description ?? e.remarks ?? "",
              timestamp: e.dateTime ?? e.timestamp ?? "",
              location: e.location ?? undefined,
            }))
          : [],
      };
    }
    return { success: false, error: json?.message ?? `HTTP ${res.status}` };
  } catch (err: any) {
    return { success: false, error: `PostEx tracking error: ${err?.message ?? "unknown"}` };
  }
}

/**
 * Get PostEx serviceable cities.
 */
export async function postexGetCities(settings: PostexSettings): Promise<string[]> {
  try {
    const res = await fetch(`${postexBase(settings)}/v2/get-operational-city`, {
      headers: headers(settings),
    });
    const json = await res.json() as any;
    if (res.ok && Array.isArray(json?.dist)) {
      return json.dist.map((c: any) => c.cityName ?? c.name ?? "").filter(Boolean);
    }
    return [];
  } catch {
    return [];
  }
}

