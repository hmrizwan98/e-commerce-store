/**
 * Layer 3 — Customer Delivery Confirmation
 * GET  /api/verify-delivery?token=<uuid>&action=confirm|dispute  -> shows a page with a button
 * POST /api/verify-delivery (same query)                          -> records the answer
 *
 * Customers receive this link in their WhatsApp delivery notification. Opening the link
 * changes nothing: WhatsApp and email scanners open links by themselves to build previews,
 * which used to confirm/dispute deliveries nobody tapped. Only the button (a POST) records it.
 * The store comes from the host the link is on (the store's own address); the old `store`
 * query value is only a fallback.
 * - action=confirm  → sets deliveryConfirmedAt on the order (COD: confirms cash collected)
 * - action=dispute  → sets customerDeliveryDisputed (flags for Super Admin review)
 *
 * No auth required (public link with a UUID token). Token is single-use-readable but
 * NOT single-use-consumed — customer can re-open the page safely. The important guard
 * is that only the holder of the token can confirm/dispute.
 */

import { type NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { FieldValue } from "firebase-admin/firestore";
import { getCurrentTenant } from "@/lib/tenant/current";

function html(title: string, message: string, color: string, extra = "") {
  return new NextResponse(
    `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f8fafc;min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:1.5rem}
  .card{max-width:420px;width:100%;background:#fff;border-radius:1.5rem;padding:2.5rem 2rem;box-shadow:0 4px 32px rgba(0,0,0,.08);text-align:center}
  .icon{font-size:3rem;margin-bottom:1rem}
  h1{font-size:1.4rem;font-weight:700;color:#0f172a;margin-bottom:.75rem}
  p{font-size:.95rem;color:#64748b;line-height:1.6}
  button{margin-top:1.25rem;padding:.75rem 1.5rem;border:0;border-radius:9999px;font-size:.95rem;font-weight:600;color:#fff;cursor:pointer}
  .badge{display:inline-block;margin-top:1.25rem;padding:.5rem 1.25rem;border-radius:9999px;font-size:.85rem;font-weight:600;background:${color};color:#fff}
</style>
</head>
<body>
<div class="card">
  <div class="icon">${color === "#22c55e" || title === "Confirm Delivery" ? "✅" : color === "#f59e0b" || title === "Report a Problem" ? "⚠️" : "❌"}</div>
  <h1>${title}</h1>
  <p>${message}</p>
  ${extra || `<div class="badge">${title}</div>`}
</div>
</body>
</html>`,
    { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }
  );
}

const INVALID = () => html("Invalid Link", "This delivery confirmation link is invalid or has expired.", "#ef4444");

function readParams(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const action = req.nextUrl.searchParams.get("action") ?? "";
  const ok = /^[A-Za-z0-9-]{8,64}$/.test(token) && (action === "confirm" || action === "dispute");
  return ok ? { token, action: action as "confirm" | "dispute" } : null;
}

async function findOrder(req: NextRequest, token: string) {
  const tenant = await getCurrentTenant();
  const storeId = tenant?.id || req.nextUrl.searchParams.get("store") || "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(storeId)) return null;
  const snap = await adminDb()
    .collection("stores")
    .doc(storeId)
    .collection("orders")
    .where("deliveryConfirmToken", "==", token)
    .limit(1)
    .get();
  return snap.empty ? null : snap.docs[0];
}

/** Opening the link: show the question with a button - never change the order here. */
export async function GET(req: NextRequest) {
  const params = readParams(req);
  if (!params) return INVALID();
  try {
    if (!(await findOrder(req, params.token))) {
      return html("Invalid Link", "We couldn't find an order matching this link. It may have expired.", "#ef4444");
    }
  } catch (err) {
    console.error("[verify-delivery] error", err);
    return html("Something went wrong", "Please try again or contact support.", "#ef4444");
  }
  const confirm = params.action === "confirm";
  const button = `<form method="post"><button type="submit" style="background:${confirm ? "#22c55e" : "#f59e0b"}">${
    confirm ? "Yes, I received my order" : "I did not receive my order"
  }</button></form>`;
  return html(
    confirm ? "Confirm Delivery" : "Report a Problem",
    confirm ? "Please tap the button below to confirm that you received your order." : "Please tap the button below to tell the store you didn't receive your order.",
    "#64748b",
    button
  );
}

/** The button: record the customer's answer. */
export async function POST(req: NextRequest) {
  const params = readParams(req);
  if (!params) return INVALID();
  const { action } = params;
  try {
    const orderDoc = await findOrder(req, params.token);
    if (!orderDoc) {
      return html("Invalid Link", "We couldn't find an order matching this link. It may have expired.", "#ef4444");
    }
    const now = Date.now();

    if (action === "confirm") {
      await orderDoc.ref.update({
        deliveryConfirmedAt: now,
        customerDeliveryDisputed: false,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return html(
        "Order Confirmed",
        "Thank you! You have confirmed that your order was received. Your feedback helps us serve you better.",
        "#22c55e"
      );
    } else {
      await orderDoc.ref.update({
        customerDeliveryDisputed: true,
        customerDeliveryDisputedAt: now,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return html(
        "Dispute Raised",
        "We have recorded your dispute. Our team will follow up within 24 hours to resolve this for you.",
        "#f59e0b"
      );
    }
  } catch (err) {
    console.error("[verify-delivery] error", err);
    return html("Something went wrong", "Please try again or contact support.", "#ef4444");
  }
}

