import React from "react";
import { notFound } from "next/navigation";
import { getOrderById } from "@/lib/firebase/repositories/orders";
import { getRecentOrderActivity } from "@/lib/firebase/repositories/order-activity-logs";
import { getOrderDocumentHistory } from "@/lib/firebase/repositories/order-documents";
import {
  getOrderAgeHours,
  getFulfillmentDurationHours,
  getDeliveryDurationHours,
  isOrderStale,
} from "@/lib/orders/order-analytics";
import OrderActions from "../OrderActions";
import OrderLifecycleActions from "../OrderLifecycleActions";
import OrderVerificationCard from "../OrderVerificationCard";
import OrderMessagesCard from "../OrderMessagesCard";
import HhcOrderCard from "../../dropshipping/HhcOrderCard";
import { getHhcOrderView } from "@/lib/integrations/hhc/hhc-orders";
import { adminDb } from "@/lib/firebase/admin";
import { requireCurrentTenant } from "@/lib/tenant/current";
import { ensureOrderVerification } from "@/lib/firebase/repositories/order-verifications";

import Link from "next/link";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";

import { getGeneralSettings } from "@/lib/firebase/repositories/site-settings";
import { formatMoney } from "@/lib/currency/format";

export const dynamic = "force-dynamic";

function formatHours(hours: number | null): string {
  if (hours === null) return "—";
  if (hours < 24) return `${hours.toFixed(1)}h`;
  return `${(hours / 24).toFixed(1)}d`;
}

export default async function AdminOrderDetailPage({ params }: { params: { id: string } }) {
  const [order, activity, documents, general] = await Promise.all([
    getOrderById(params.id),
    getRecentOrderActivity(params.id),
    getOrderDocumentHistory(params.id),
    getGeneralSettings(),
  ]);
  if (!order) notFound();
  // COD only - evaluated once and persisted, so this is a single doc read on later views.
  const verification = await ensureOrderVerification(order);
  // Mirrors getCodFulfillmentBlock() for the UI; the server actions enforce it regardless.
  const fulfillmentBlockedReason =
    verification?.status === "pending"
      ? "Approve this COD order in the Order Verification card before fulfilling it."
      : verification?.status === "rejected"
        ? "This COD order was rejected during verification."
        : null;
  const amountLabel = formatMoney(order.total, general);
  // Only orders containing HHC-imported products get the card (one cheap supplierLinks query).
  const tenant = await requireCurrentTenant();
  const hhcView = await getHhcOrderView(adminDb().collection("stores").doc(tenant.id), order.id).catch((err) => {
    console.error("[hhc] order view failed", err instanceof Error ? err.message : err);
    return null;
  });

  return (
    <>
      {/* SCREEN UI (Hidden when printing!) */}
      <div className="w-full space-y-6 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div>
            <div className="flex items-center gap-3">
              <Link
                prefetch={false}
                href="/admin/orders"
                className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-bold rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all group"
              >
                <ArrowLeftIcon className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                <span>Back to All Orders</span>
              </Link>
              <span className="text-xs font-mono font-bold text-slate-400">/</span>
              <span className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400">
                #{order.orderNumber}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight mt-2">
              Order {order.orderNumber}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-3 py-1 text-xs font-bold rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/60">
              Placed {order.createdAt ? new Date(order.createdAt).toLocaleDateString() : "Recently"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Main Left Column (7 Columns) */}
          <div className="lg:col-span-7 space-y-6">
            {/* Items Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 shadow-xs">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100 mb-4 flex items-center justify-between">
                <span>Order Items ({order.items.length})</span>
                <span className="text-xs font-mono text-slate-400">Subtotal: {formatMoney(order.subtotal, general)}</span>
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {order.items.map((item, i) => (
                  <div key={i} className="flex justify-between items-center py-3.5 text-xs">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-slate-100 text-sm">{item.name}</p>
                      <p className="text-slate-500 font-mono mt-0.5">
                        Qty: <span className="font-bold text-slate-700 dark:text-slate-300">{item.quantity}</span> · {formatMoney(item.unitPrice, general)} each
                      </p>
                    </div>
                    <p className="font-extrabold text-slate-900 dark:text-slate-100 text-sm font-mono">{formatMoney(item.lineTotal, general)}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Items Subtotal</span>
                  <span className="font-mono font-semibold">{formatMoney(order.subtotal, general)}</span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Shipping Cost</span>
                  <span className="font-mono font-semibold">{formatMoney(order.shippingCost, general)}</span>
                </div>
                <div className="flex justify-between text-slate-900 dark:text-slate-100 font-extrabold text-sm border-t border-slate-200 dark:border-slate-800 pt-3">
                  <span>Total Amount</span>
                  <span className="font-mono text-indigo-600 dark:text-indigo-400">{formatMoney(order.total, general)}</span>
                </div>
              </div>
            </div>

            {/* Shipping Address Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 shadow-xs">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100 mb-3">Shipping &amp; Delivery Address</h2>
              <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed bg-slate-50/70 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-1">
                <p className="font-extrabold text-sm text-slate-900 dark:text-slate-100">{order.shippingAddress.fullName}</p>
                <p className="font-mono text-slate-600 dark:text-slate-400">📞 {order.shippingAddress.phone}</p>
                <p className="mt-1 font-medium">
                  {order.shippingAddress.line1}
                  {order.shippingAddress.line2 && <>, {order.shippingAddress.line2}</>}
                </p>
                <p className="font-medium">
                  {order.shippingAddress.city}
                  {order.shippingAddress.state ? `, ${order.shippingAddress.state}` : ""}{" "}
                  {order.shippingAddress.postalCode}
                </p>
                <p className="font-bold text-indigo-600 dark:text-indigo-400">{order.shippingAddress.country}</p>
                {order.shippingAddress.addressType && (
                  <p className="font-semibold text-slate-600 dark:text-slate-400">
                    {order.shippingAddress.addressType === "office"
                      ? "🏢 Office / Commercial delivery (9 AM - 5 PM)"
                      : "🏠 Home delivery (all day)"}
                  </p>
                )}
              </div>
            </div>

            {/* Status History Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 shadow-xs">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100 mb-4">Status History Timeline</h2>
              <div className="space-y-3 text-xs">
                {order.statusHistory?.map((h, i) => (
                  <div key={i} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                    <span className="capitalize font-bold text-slate-900 dark:text-slate-100">{h.status}</span>
                    <span className="text-slate-500 font-mono" suppressHydrationWarning>
                      {new Date(h.at).toLocaleString()}
                    </span>
                  </div>
                ))}
                {!order.statusHistory?.length && (
                  <p className="text-slate-500 text-xs italic">No status changes recorded yet.</p>
                )}
              </div>
            </div>

            <OrderLifecycleActions
              order={order}
              activity={activity}
              documents={documents}
              fulfillmentBlockedReason={fulfillmentBlockedReason}
            />
          </div>

          {/* Right Sidebar Column (5 Columns) */}
          <div className="lg:col-span-5 space-y-6">
            {verification && (
              <OrderVerificationCard
                order={order}
                verification={verification}
                storeName={general.storeName || "our store"}
                amountLabel={amountLabel}
              />
            )}

            {hhcView && <HhcOrderCard view={JSON.parse(JSON.stringify(hhcView))} />}

            {/* Manage Order Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 shadow-xs h-fit">
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">Manage Order</h2>
                <span className="text-xs font-mono font-bold uppercase text-slate-500 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg">
                  {order.paymentMethod.replace("_", " ")}
                </span>
              </div>
              <OrderActions order={order} fulfillmentBlockedReason={fulfillmentBlockedReason} />
            </div>

            {/* Delivery & Customer Verification Card (Integrity Protection) */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 shadow-xs h-fit">
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">Delivery &amp; Integrity Check</h2>
                <span className="text-[10px] font-mono font-bold uppercase text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded">
                  Protection
                </span>
              </div>
              <div className="space-y-3 text-xs">
                {/* Customer Delivery Confirmation */}
                <div className="flex justify-between items-center py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-600 dark:text-slate-400 font-medium">Customer Confirmation</span>
                  {order.customerDeliveryDisputed ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400 border border-rose-300 dark:border-rose-800">
                      ⚠️ Disputed by customer
                    </span>
                  ) : order.deliveryConfirmedAt ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800">
                      ✓ Confirmed ({new Date(order.deliveryConfirmedAt).toLocaleDateString()})
                    </span>
                  ) : order.orderStatus === "delivered" ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
                      ⏳ Verification Pending
                    </span>
                  ) : (
                    <span className="text-slate-400 italic">Generated on delivery</span>
                  )}
                </div>

                {/* COD Commission Ledger Lock */}
                {order.paymentMethod === "cod" && (
                  <div className="flex justify-between items-center py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-600 dark:text-slate-400 font-medium">Platform Commission</span>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                        order.orderStatus === "delivered"
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                      }`}
                    >
                      {order.orderStatus === "delivered" ? "🔒 Auto-Locked in Ledger" : "⏳ Locks on Delivery"}
                    </span>
                  </div>
                )}

                {/* Courier Service & Consignment */}
                <div className="flex justify-between items-center py-1.5">
                  <span className="text-slate-600 dark:text-slate-400 font-medium">Courier Provider</span>
                  <div className="flex items-center gap-2 text-right">
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {order.courierName || "Self-managed"}
                    </span>
                    {order.trackingNumber && (
                      <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded">
                        #{order.trackingNumber}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <OrderMessagesCard order={JSON.parse(JSON.stringify(order))} />

            {/* Order Analytics Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 shadow-xs h-fit">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100 mb-4">Order Performance Analytics</h2>
              <div className="space-y-3 text-xs">
                <div className="flex justify-between items-center py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500 font-medium">Order Age</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{formatHours(getOrderAgeHours(order))}</span>
                </div>
                <div className="flex justify-between items-center py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500 font-medium">Fulfillment Duration</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{formatHours(getFulfillmentDurationHours(order))}</span>
                </div>
                <div className="flex justify-between items-center py-1.5">
                  <span className="text-slate-500 font-medium">Delivery Duration</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{formatHours(getDeliveryDurationHours(order))}</span>
                </div>
                {isOrderStale(order) && (
                  <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 p-2.5 rounded-xl border border-amber-200 dark:border-amber-800 mt-2">
                    ⚠️ Order status has not been updated in over 48 hours.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Print page setup for the invoice only: A4 with zero page margin, which stops the browser
          from adding its own date / title / URL header and footer; the spacing comes from the
          invoice's own padding instead. Rendered only on this page, so other pages print as before. */}
      <style>{`@media print { @page { size: A4; margin: 0; } html, body { background: #fff !important; } }`}</style>

      {/* DEDICATED PRINT-ONLY COMMERCIAL INVOICE RECEIPT */}
      <div className="invoice-print hidden print:block p-8 print:p-[14mm] bg-white text-slate-900 font-sans max-w-2xl print:max-w-none mx-auto border border-slate-300 print:border-0 rounded-xl">
        <div className="flex justify-between items-start border-b border-slate-300 pb-6 mb-6">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900">{general.storeName || "Store Invoice"}</h1>
            <p className="text-xs text-slate-600 mt-1">{general.storeEmail || ""} {general.storePhone ? `· ${general.storePhone}` : ""}</p>
          </div>
          <div className="text-right">
            <span className="inline-block text-xs font-mono font-bold uppercase tracking-wider text-slate-900 border border-slate-900 px-3 py-1 rounded-full">
              ORDER INVOICE
            </span>
            <h2 className="text-lg font-mono font-extrabold text-slate-900 mt-2">#{order.orderNumber}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Date: {order.createdAt ? new Date(order.createdAt).toLocaleDateString() : new Date().toLocaleDateString()}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-6 mb-6 pb-6 border-b border-slate-200 text-xs">
          <div>
            <h3 className="font-bold uppercase tracking-wider text-slate-500 mb-1">Customer Details:</h3>
            <p className="font-extrabold text-sm text-slate-900">{order.shippingAddress?.fullName || order.guestName || "Valued Customer"}</p>
            <p className="text-slate-700 font-mono mt-0.5">📞 {order.shippingAddress?.phone}</p>
            <p className="text-slate-600 mt-1">
              {[order.shippingAddress?.line1, order.shippingAddress?.line2, order.shippingAddress?.city, order.shippingAddress?.state, order.shippingAddress?.postalCode, order.shippingAddress?.country].filter(Boolean).join(", ")}
            </p>
          </div>
          <div className="text-right">
            <h3 className="font-bold uppercase tracking-wider text-slate-500 mb-1">Shipping &amp; Payment:</h3>
            <p className="text-slate-700"><span className="font-bold">Payment Method:</span> {order.paymentMethod.toUpperCase()}</p>
            <p className="text-slate-700"><span className="font-bold">Payment Status:</span> {order.paymentStatus.toUpperCase()}</p>
            {order.trackingNumber && (
              <p className="text-slate-900 font-mono font-bold mt-1.5 bg-slate-100 p-1.5 rounded-lg inline-block">
                Tracking ID: {order.trackingNumber}
              </p>
            )}
          </div>
        </div>

        <table className="w-full text-xs text-left mb-6 border-collapse">
          <thead>
            <tr className="border-b-2 border-slate-300 bg-slate-100 text-slate-700 font-mono uppercase">
              <th className="py-2.5 px-3">Item Description</th>
              <th className="py-2.5 px-3 text-center">Qty</th>
              <th className="py-2.5 px-3 text-right">Unit Price</th>
              <th className="py-2.5 px-3 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {order.items.map((item, idx) => (
              <tr key={idx} className="break-inside-avoid">
                <td className="py-2.5 px-3 font-semibold text-slate-800">{item.name}</td>
                <td className="py-2.5 px-3 text-center font-mono">{item.quantity}</td>
                <td className="py-2.5 px-3 text-right font-mono">{formatMoney(item.unitPrice, general)}</td>
                <td className="py-2.5 px-3 text-right font-mono font-bold">{formatMoney(item.lineTotal, general)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex justify-end text-xs mb-8 break-inside-avoid">
          <div className="w-60 space-y-1.5 border-t border-slate-300 pt-3">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal:</span>
              <span className="font-mono">{formatMoney(order.subtotal, general)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Shipping Fee:</span>
              <span className="font-mono">{formatMoney(order.shippingCost, general)}</span>
            </div>
            {order.tax ? (
              <div className="flex justify-between text-slate-600">
                <span>Tax:</span>
                <span className="font-mono">{formatMoney(order.tax, general)}</span>
              </div>
            ) : null}
            <div className="flex justify-between text-slate-900 font-extrabold text-sm border-t-2 border-slate-900 pt-2">
              <span>Total Amount:</span>
              <span className="font-mono">{formatMoney(order.total, general)}</span>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4 text-center text-[10px] text-slate-500">
          <p className="font-bold text-slate-700">Thank you for shopping with {general.storeName || "our store"}!</p>
          <p className="mt-0.5">This is an official computer-generated receipt for your order.</p>
        </div>
      </div>
    </>
  );
}
