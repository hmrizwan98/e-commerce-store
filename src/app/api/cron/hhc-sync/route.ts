import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { adminDb } from "@/lib/firebase/admin";
import { getHhcClient } from "@/lib/integrations/hhc/hhc-connection";
import { syncHhcProducts } from "@/lib/integrations/hhc/hhc-sync";
import { syncHhcOrderStatuses } from "@/lib/integrations/hhc/hhc-orders";

/**
 * Daily HHC sync for every store connected to HHC (vercel.json "crons"): stock/cost of imported
 * products + status/tracking of orders sent to HHC (forward-only order status moves). Vercel calls it with
 * "Authorization: Bearer $CRON_SECRET"; without CRON_SECRET configured it refuses to run.
 * Only counts are returned - no store data.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(req: Request) {
  if (!process.env.CRON_SECRET?.trim()) return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const deadline = Date.now() + 50_000; // stay inside maxDuration
  const stores = await adminDb().collection("stores").where("status", "==", "active").get();
  const result = { stores: 0, connected: 0, productsChecked: 0, stockUpdated: 0, costChanges: 0, ordersChecked: 0, statusAdvanced: 0, trackingAdded: 0, errors: 0, timedOut: false };
  for (const s of stores.docs) {
    if (Date.now() > deadline) {
      result.timedOut = true;
      break;
    }
    result.stores++;
    try {
      const client = await getHhcClient(s.ref);
      if (!client) continue;
      result.connected++;
      const p = await syncHhcProducts(s.ref, client, { limit: 100, deadline });
      result.productsChecked += p.checked;
      result.stockUpdated += p.stockUpdated;
      result.costChanges += p.costChanges;
      result.errors += p.errors;
      const o = await syncHhcOrderStatuses(s.ref, client, { deadline });
      result.ordersChecked += o.checked;
      result.trackingAdded += o.trackingAdded;
      result.statusAdvanced += o.statusAdvanced;
    } catch (err) {
      result.errors++;
      console.error("[cron hhc-sync] store failed", s.id, err instanceof Error ? err.message : err);
    }
  }
  return NextResponse.json(result);
}
