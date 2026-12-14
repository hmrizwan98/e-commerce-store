"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import {
  decideHhcRcpAction,
  listHhcCostChangesAction,
  listHhcRcpAction,
  repriceHhcProductAction,
  syncHhcNowAction,
} from "./actions";

const card = "bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-3";
const rs = (n: number) => `Rs.${Math.round(n).toLocaleString()}`;

type Rcp = Extract<Awaited<ReturnType<typeof listHhcRcpAction>>, { success: true }>["items"][number];
type CostChange = Extract<Awaited<ReturnType<typeof listHhcCostChangesAction>>, { success: true }>["items"][number];

function RcpRow({ item, onDone }: { item: Rcp; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  async function decide(decision: "reattempt" | "return") {
    if (decision === "return" && !confirm("Return this parcel to the supplier? HHC will deduct the return charges.")) return;
    setBusy(true);
    try {
      const r = await decideHhcRcpAction(item.id, decision, reason);
      if (!r.success) return toast.error(r.error);
      toast.success(decision === "reattempt" ? "Re-attempt requested" : "Return confirmed");
      onDone();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 space-y-2 text-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <p className="font-medium">
          {item.customerName} · {item.customerPhone}
          {item.orderId ? (
            <Link prefetch={false} href={`/admin/orders/${item.orderId}` as never} className="ml-2 text-primary-600 underline">
              Order {item.orderNumber}
            </Link>
          ) : null}
        </p>
        <span className="text-neutral-500">HHC #{item.id}{item.trackingNo ? ` · ${item.courier} ${item.trackingNo}` : ""}</span>
      </div>
      <p className="text-neutral-600 dark:text-neutral-400">{item.address}</p>
      {item.products.length > 0 && <p className="text-neutral-500">{item.products.join(", ")}</p>}
      <p className="text-amber-700">Courier says: {item.reason || "delivery failed"}</p>
      {item.decision ? (
        <p className="text-green-700">You chose {item.decision.decision === "reattempt" ? "re-attempt" : "return"}{item.decision.reason ? ` - ${item.decision.reason}` : ""}.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <input
            className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent"
            placeholder="Note for the courier, e.g. customer confirmed - call before delivery"
            value={reason}
            maxLength={255}
            onChange={(e) => setReason(e.target.value)}
          />
          <button type="button" disabled={busy} onClick={() => decide("reattempt")} className="px-4 py-2 rounded-full bg-primary-6000 text-white disabled:opacity-50">
            Re-attempt
          </button>
          <button type="button" disabled={busy} onClick={() => decide("return")} className="px-4 py-2 rounded-full border border-red-300 text-red-600 disabled:opacity-50">
            Return
          </button>
        </div>
      )}
    </div>
  );
}

export default function HhcOperations() {
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [changes, setChanges] = useState<CostChange[] | null>(null);
  const [rcp, setRcp] = useState<Rcp[] | null>(null);
  const [rcpError, setRcpError] = useState<string | null>(null);

  async function loadChanges() {
    const r = await listHhcCostChangesAction();
    if (r.success) setChanges(r.items);
  }
  async function loadRcp() {
    const r = await listHhcRcpAction();
    if (r.success) {
      setRcp(r.items);
      setRcpError(null);
    } else setRcpError(r.error);
  }
  useEffect(() => {
    void loadChanges();
    void loadRcp();
  }, []);

  async function syncNow() {
    setSyncing(true);
    try {
      const r = await syncHhcNowAction();
      if (!r.success) return toast.error(r.error);
      const s = r.summary;
      setLastSync(
        `Checked ${s.checked} products: ${s.stockUpdated} stock updated, ${s.unavailable} no longer on HHC, ${s.costChanges} cost changes${s.errors ? `, ${s.errors} errors` : ""}. Orders: ${r.orders.checked} checked, ${r.orders.statusAdvanced} status updated, ${r.orders.trackingAdded} tracking numbers added.`
      );
      await loadChanges();
    } finally {
      setSyncing(false);
    }
  }

  async function reprice(productId: string) {
    const r = await repriceHhcProductAction(productId);
    if (!r.success) return toast.error(r.error);
    toast.success(`New price ${rs(r.price)}`);
    await loadChanges();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className={card}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Stock, prices &amp; order status</h2>
          <button type="button" disabled={syncing} onClick={syncNow} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-neutral-300 dark:border-neutral-700 text-sm disabled:opacity-50">
            <ArrowPathIcon className={`w-4 h-4 ${syncing ? "animate-spin" : ""}`} /> {syncing ? "Syncing…" : "Sync now"}
          </button>
        </div>
        <p className="text-xs text-neutral-500">
          Also runs automatically once a day. Stock follows HHC; your prices never change by themselves - when HHC&apos;s cost changes the product is listed here.
        </p>
        {lastSync && <p className="text-sm">{lastSync}</p>}
        {changes && changes.length > 0 ? (
          <ul className="space-y-2 text-sm">
            {changes.map((c) => (
              <li key={c.productId} className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 dark:border-neutral-800 pt-2">
                <span>
                  <Link prefetch={false} href={`/admin/products/${c.productId}/edit` as never} className="font-medium underline">
                    {c.name}
                  </Link>{" "}
                  - HHC cost {rs(c.from)} → <strong className={c.to > c.from ? "text-red-600" : "text-green-700"}>{rs(c.to)}</strong>, your price {rs(c.price)}
                </span>
                <button type="button" onClick={() => reprice(c.productId)} className="px-3 py-1.5 rounded-full bg-primary-6000 text-white text-xs">
                  Apply my markup
                </button>
              </li>
            ))}
          </ul>
        ) : (
          changes && <p className="text-sm text-neutral-500">No HHC cost changes.</p>
        )}
      </div>

      <div className={card}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Failed deliveries (RCP)</h2>
          <button type="button" onClick={loadRcp} className="text-sm underline">Refresh</button>
        </div>
        <p className="text-xs text-neutral-500">
          The courier couldn&apos;t deliver these. Call the customer, then ask for a re-attempt or return the parcel - HHC gives about 24 hours before returning it automatically.
        </p>
        {rcpError && <p className="text-sm text-red-600">{rcpError}</p>}
        {rcp && rcp.length === 0 && <p className="text-sm text-neutral-500">Nothing needs action.</p>}
        <div className="space-y-2">
          {rcp?.map((item) => (
            <RcpRow key={item.id} item={item} onDone={loadRcp} />
          ))}
        </div>
      </div>
    </div>
  );
}
