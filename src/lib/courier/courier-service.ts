/**
 * Unified Courier Service — dispatches to PostEx or Leopards based on the store's
 * courier settings. Trax is "coming soon" (no public API docs available).
 *
 * All functions are OPTIONAL — a failure never blocks order status changes.
 */
import "server-only";
import { adminDb } from "@/lib/firebase/admin";
import { requireCurrentTenant } from "@/lib/tenant/current";
import { getOrderById } from "@/lib/firebase/repositories/orders";
import { postexBookShipment, postexTrackShipment } from "./postex-service";
import { leopardsBookPacket, leopardsTrackPacket } from "./leopards-service";
import { loadCourierSettings } from "./courier-credentials";
import type { CourierCredentials, CourierProvider } from "./courier-settings";
import type { Order } from "@/types/order";

export interface TrackingInfo {
  courier: string;
  trackingNumber: string;
  status?: string;
  events?: { status: string; description: string; timestamp: string; location?: string }[];
}

type CourierConfig = { provider: CourierProvider } & CourierCredentials;

/** The current store's courier provider + decrypted credentials (server memory only). */
async function getCourierSettings(): Promise<CourierConfig | null> {
  const tenant = await requireCurrentTenant();
  const { publicCourier, credentials } = await loadCourierSettings(adminDb().collection("stores").doc(tenant.id));
  return { provider: publicCourier.provider, ...credentials };
}

/**
 * Book a shipment with the configured courier for a given order.
 * Returns the tracking number on success, null if no courier is configured or booking fails.
 */
export async function bookOrderWithCourier(
  orderId: string,
  storeId: string
): Promise<{ trackingNumber: string; courierName: string } | null> {
  const [order, courierCfg] = await Promise.all([
    getOrderById(orderId),
    getCourierSettings(),
  ]);

  if (!order || !courierCfg || courierCfg.provider === "none") return null;

  if (courierCfg.provider === "postex" && courierCfg.postex?.apiToken) {
    const result = await postexBookShipment(order, {
      apiToken: courierCfg.postex.apiToken,
      pickupAddress: courierCfg.postex.pickupAddress,
      originCity: courierCfg.postex.originCity,
    });
    if (result.success && result.trackingNumber) {
      return { trackingNumber: result.trackingNumber, courierName: "PostEx" };
    }
    console.error("[courier] PostEx booking failed", result.error);
    return null;
  }

  if (courierCfg.provider === "leopards" && courierCfg.leopards?.apiKey) {
    const result = await leopardsBookPacket(order, {
      apiKey: courierCfg.leopards.apiKey,
      apiPassword: courierCfg.leopards.apiPassword,
      originCity: courierCfg.leopards.originCity,
    });
    if (result.success && result.trackingNumber) {
      return { trackingNumber: result.trackingNumber, courierName: "Leopards Courier" };
    }
    console.error("[courier] Leopards booking failed", result.error);
    return null;
  }

  return null;
}

/**
 * Fetch live tracking for an order that already has a trackingNumber.
 * Returns null if courier is not configured or tracking fails.
 */
export async function trackOrderWithCourier(
  order: Order
): Promise<TrackingInfo | null> {
  if (!order.trackingNumber) return null;
  const courierCfg = await getCourierSettings();
  if (!courierCfg || courierCfg.provider === "none") return null;

  if (courierCfg.provider === "postex" && courierCfg.postex?.apiToken) {
    const result = await postexTrackShipment(order.trackingNumber, {
      apiToken: courierCfg.postex.apiToken,
    });
    if (result.success) {
      return { courier: "PostEx", trackingNumber: order.trackingNumber, status: result.status, events: result.events };
    }
    return null;
  }

  if (courierCfg.provider === "leopards" && courierCfg.leopards?.apiKey) {
    const result = await leopardsTrackPacket(order.trackingNumber, {
      apiKey: courierCfg.leopards.apiKey,
      apiPassword: courierCfg.leopards.apiPassword,
    });
    if (result.success) {
      return { courier: "Leopards", trackingNumber: order.trackingNumber, status: result.status, events: result.events };
    }
    return null;
  }

  return null;
}

