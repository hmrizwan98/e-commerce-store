/**
 * Leopards Courier Integration (Pakistan)
 * API Base: https://api.leopardscod.com/webapi/
 * Auth: api_key + api_password in request body
 */
import "server-only";
import type { Order } from "@/types/order";

export interface LeopardsSettings {
  apiKey: string;
  apiPassword: string;
  originCity?: string;
}

export interface LeopardsBookingResult {
  success: boolean;
  trackingNumber?: string;
  error?: string;
}

export interface LeopardsTrackingEvent {
  status: string;
  description: string;
  timestamp: string;
}

export interface LeopardsTrackingResult {
  success: boolean;
  status?: string;
  events?: LeopardsTrackingEvent[];
  error?: string;
}

const BASE = "https://api.leopardscod.com/webapi";

function auth(settings: LeopardsSettings) {
  return { api_key: settings.apiKey, api_password: settings.apiPassword };
}

function summarizeItems(order: Order): string {
  return order.items.map((i) => `${i.name} x${i.quantity}`).join(", ").slice(0, 150);
}

/**
 * Book a packet (shipment) with Leopards Courier.
 * Returns the Leopards tracking number on success.
 */
export async function leopardsBookPacket(
  order: Order,
  settings: LeopardsSettings
): Promise<LeopardsBookingResult> {
  const payload = {
    ...auth(settings),
    booked_packet_weight: 0.5,
    booked_packet_no_piece: order.items.reduce((s, i) => s + i.quantity, 0),
    booked_packet_collect_amount: order.paymentMethod === "cod" ? order.total : 0,
    booked_packet_order_id: order.orderNumber,
    origin_city: settings.originCity ?? "",
    destination_city: order.shippingAddress.city,
    shipment_name_eng: order.shippingAddress.fullName,
    shipment_phone: order.shippingAddress.phone,
    shipment_address: [order.shippingAddress.line1, order.shippingAddress.line2].filter(Boolean).join(", "),
    shipment_email: (order as any).guestEmail ?? "",
    shipment_goods_desc: summarizeItems(order),
    shipment_pieces_quantity: order.items.reduce((s, i) => s + i.quantity, 0),
    shipment_charge_type: "cod",
    special_instructions: "",
    vol_weight_w: 10,
    vol_weight_h: 5,
    vol_weight_d: 5,
  };

  try {
    const res = await fetch(`${BASE}/bookPacket/format/json`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json() as any;
    // Leopards returns status=1 on success with track_number
    if (json?.status === 1 && json?.packet_data?.track_number) {
      return { success: true, trackingNumber: String(json.packet_data.track_number) };
    }
    const errMsg = json?.error ?? json?.message ?? `Status ${json?.status ?? res.status}`;
    return { success: false, error: `Leopards: ${errMsg}` };
  } catch (err: any) {
    return { success: false, error: `Leopards network error: ${err?.message ?? "unknown"}` };
  }
}

/**
 * Track a Leopards shipment by tracking number.
 */
export async function leopardsTrackPacket(
  trackingNumber: string,
  settings: LeopardsSettings
): Promise<LeopardsTrackingResult> {
  const payload = {
    ...auth(settings),
    track_numbers: trackingNumber,
  };
  try {
    const res = await fetch(`${BASE}/trackBookedPackets/format/json`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json() as any;
    if (json?.status === 1 && json?.packet_list?.length) {
      const pkt = json.packet_list[0];
      return {
        success: true,
        status: pkt.booked_packet_status ?? pkt.status,
        events: Array.isArray(pkt.Activity)
          ? pkt.Activity.map((e: any) => ({
              status: e.Status ?? "",
              description: e.Description ?? e.Remarks ?? "",
              timestamp: e.DateTime ?? "",
            }))
          : [],
      };
    }
    return { success: false, error: json?.error ?? `HTTP ${res.status}` };
  } catch (err: any) {
    return { success: false, error: `Leopards tracking error: ${err?.message ?? "unknown"}` };
  }
}

/**
 * Get Leopards serviceable cities.
 */
export async function leopardsGetCities(settings: LeopardsSettings): Promise<string[]> {
  try {
    const res = await fetch(`${BASE}/getAllCities/format/json`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(auth(settings)),
    });
    const json = await res.json() as any;
    if (json?.status === 1 && Array.isArray(json?.city_list)) {
      return json.city_list.map((c: any) => c.name ?? c.city_name ?? "").filter(Boolean);
    }
    return [];
  } catch {
    return [];
  }
}

