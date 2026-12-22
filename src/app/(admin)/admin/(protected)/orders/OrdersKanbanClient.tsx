"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatMoney } from "@/lib/currency/CurrencyContext";
import { ALLOWED_ORDER_STATUS_TRANSITIONS } from "@/lib/orders/order-status-transitions";
import { updateOrderStatus } from "./actions";
import type { OrderStatus } from "@/types/order";
import type { OrderBoardCard, OrderBoardColumn } from "@/lib/firebase/repositories/orders";

const LABEL: Record<OrderStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  processing: "Processing",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

/** Text of the "move to the next step" button on a card. */
const NEXT_ACTION: Partial<Record<OrderStatus, string>> = {
  pending: "Confirm",
  confirmed: "Processing",
  processing: "Packed",
  packed: "Shipped",
  shipped: "Delivered",
};

const DOT: Record<OrderStatus, string> = {
  pending: "bg-amber-400",
  confirmed: "bg-sky-500",
  processing: "bg-indigo-500",
  packed: "bg-violet-500",
  shipped: "bg-blue-600",
  delivered: "bg-emerald-500",
  cancelled: "bg-rose-500",
  refunded: "bg-slate-400",
};

const PAYMENT_BADGE: Record<string, { text: string; cls: string }> = {
  unpaid: { text: "Unpaid", cls: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900" },
  proof_submitted: { text: "Proof sent", cls: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900" },
  paid: { text: "Paid", cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900" },
  failed: { text: "Failed", cls: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900" },
  refunded: { text: "Refunded", cls: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700" },
};

const METHOD: Record<string, string> = { cod: "COD", bank_transfer: "Bank", jazzcash: "JazzCash" };

function nextStatus(s: OrderStatus): OrderStatus | undefined {
  return (ALLOWED_ORDER_STATUS_TRANSITIONS[s] ?? []).find((t) => t !== "cancelled");
}

function canMove(from: OrderStatus, to: OrderStatus): boolean {
  return (ALLOWED_ORDER_STATUS_TRANSITIONS[from] ?? []).includes(to);
}

function timeLabel(ms?: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  const sameDay = new Date().toDateString() === d.toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString([], { day: "numeric", month: "short" });
}

/**
 * Orders as a board: one column per status. A card moves to the next step with its button,
 * or by dragging it onto a column it is allowed to go to (desktop). Every move runs the same
 * server action as the order page, so its checks (allowed steps, COD verification) and side
 * effects (WhatsApp, courier booking, COD marked paid on delivery) are identical.
 */
export default function OrdersKanbanClient({ columns: initial }: { columns: OrderBoardColumn[] }) {
  const router = useRouter();
  const formatMoney = useFormatMoney();
  const [columns, setColumns] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [dragging, setDragging] = useState<OrderBoardCard | null>(null);
  const [overStatus, setOverStatus] = useState<OrderStatus | null>(null);
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string; orderId?: string } | null>(null);
  const [query, setQuery] = useState("");
  const [refreshing, startRefresh] = useTransition();

  // Fresh server data (Refresh, or navigating back) replaces the local board.
  useEffect(() => setColumns(initial), [initial]);

  const q = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      columns.map((c) => ({
        ...c,
        cards: q
          ? c.cards.filter((o) => [o.orderNumber, o.customerName, o.phone, o.city].some((v) => v?.toLowerCase().includes(q)))
          : c.cards,
      })),
    [columns, q]
  );

  const moveLocally = (card: OrderBoardCard, to: OrderStatus) =>
    setColumns((cols) =>
      cols.map((c) => {
        if (c.status === card.orderStatus) return { ...c, total: Math.max(0, c.total - 1), cards: c.cards.filter((o) => o.id !== card.id) };
        if (c.status === to) return { ...c, total: c.total + 1, cards: [{ ...card, orderStatus: to }, ...c.cards] };
        return c;
      })
    );

  async function move(card: OrderBoardCard, to: OrderStatus) {
    if (busy || card.orderStatus === to) return;
    if (!canMove(card.orderStatus, to)) {
      setMessage({ kind: "error", text: `${card.orderNumber}: can't go from ${LABEL[card.orderStatus]} to ${LABEL[to]}. Orders move one step at a time (or to Cancelled).` });
      return;
    }
    let note: string | undefined;
    if (to === "cancelled") {
      const reason = window.prompt(`Cancel order ${card.orderNumber}? Write a reason (required for COD orders awaiting verification):`, "");
      if (reason === null) return;
      note = reason.trim() || undefined;
    }
    setBusy(card.id);
    setMessage(null);
    const before = columns;
    moveLocally(card, to);
    try {
      const res = await updateOrderStatus(card.id, to, note);
      if (!res.ok) {
        setColumns(before);
        setMessage({ kind: "error", text: `${card.orderNumber}: ${res.error}`, orderId: card.id });
      } else {
        setMessage({ kind: "ok", text: `${card.orderNumber} moved to ${LABEL[to]}.` });
      }
    } catch {
      setColumns(before);
      setMessage({ kind: "error", text: `${card.orderNumber}: could not update the order. Please try again.`, orderId: card.id });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search order #, name, phone or city…"
          className="w-full sm:w-80 px-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
        />
        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span className="hidden md:inline">Drag a card to the next column, or use its button.</span>
          <button
            type="button"
            onClick={() => startRefresh(() => router.refresh())}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-200 hover:border-indigo-400 disabled:opacity-60"
            disabled={refreshing}
          >
            {refreshing ? "Refreshing…" : "↻ Refresh"}
          </button>
        </div>
      </div>

      {message && (
        <div
          role={message.kind === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-3 px-4 py-3 rounded-xl text-sm border ${
            message.kind === "error"
              ? "bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-200"
              : "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-200"
          }`}
        >
          <span>
            {message.text}
            {message.orderId && (
              <Link href={`/admin/orders/${message.orderId}` as any} className="ms-2 font-bold underline">
                Open order
              </Link>
            )}
          </span>
          <button type="button" aria-label="Dismiss" onClick={() => setMessage(null)} className="font-bold opacity-70 hover:opacity-100">
            ✕
          </button>
        </div>
      )}

      <div className="flex gap-4 overflow-x-auto pb-4 snap-x">
        {visible.map((col) => {
          const allowedDrop = dragging ? canMove(dragging.orderStatus, col.status) : false;
          const isOver = overStatus === col.status;
          return (
            <section
              key={col.status}
              aria-label={`${LABEL[col.status]} orders`}
              onDragOver={(e) => {
                if (!dragging || !allowedDrop) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (overStatus !== col.status) setOverStatus(col.status);
              }}
              onDragLeave={() => isOver && setOverStatus(null)}
              onDrop={(e) => {
                e.preventDefault();
                const card = dragging;
                setDragging(null);
                setOverStatus(null);
                if (card) void move(card, col.status);
              }}
              className={`snap-start shrink-0 w-[85vw] sm:w-80 rounded-2xl border p-3 flex flex-col max-h-[calc(100vh-14rem)] transition-colors ${
                isOver
                  ? "border-indigo-400 bg-indigo-50/70 dark:bg-indigo-950/30"
                  : dragging && !allowedDrop && dragging.orderStatus !== col.status
                  ? "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40 opacity-50"
                  : "border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60"
              }`}
            >
              <header className="flex items-center justify-between px-1 pb-3">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-slate-100">
                  <span className={`w-2.5 h-2.5 rounded-full ${DOT[col.status]}`} aria-hidden />
                  {LABEL[col.status]}
                </h2>
                <span className="min-w-7 px-2 py-0.5 text-center text-xs font-bold rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                  {col.total}
                </span>
              </header>

              <div className="flex-1 overflow-y-auto space-y-3 pe-0.5">
                {col.cards.length === 0 && (
                  <div className="py-8 text-center text-xs text-slate-400 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    {q ? "No matches" : "No orders"}
                  </div>
                )}
                {col.cards.map((o) => {
                  const next = nextStatus(o.orderStatus);
                  const pay = PAYMENT_BADGE[o.paymentStatus] ?? PAYMENT_BADGE.unpaid;
                  const isBusy = busy === o.id;
                  const canCancel = canMove(o.orderStatus, "cancelled");
                  return (
                    <article
                      key={o.id}
                      draggable={!busy && Boolean(next || canCancel)}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", o.id);
                        setDragging(o);
                      }}
                      onDragEnd={() => {
                        setDragging(null);
                        setOverStatus(null);
                      }}
                      className={`rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3.5 shadow-xs ${
                        next || canCancel ? "cursor-grab active:cursor-grabbing" : ""
                      } ${isBusy ? "opacity-60" : ""} ${dragging?.id === o.id ? "ring-2 ring-indigo-400" : ""}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/admin/orders/${o.id}` as any}
                          className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-indigo-600 truncate"
                        >
                          {o.orderNumber}
                        </Link>
                        <span className={`shrink-0 px-2 py-0.5 text-[10px] font-extrabold uppercase rounded-md border ${pay.cls}`}>{pay.text}</span>
                      </div>
                      <p className="mt-2 text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{o.customerName}</p>
                      <div className="mt-1 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          {o.itemCount} {o.itemCount === 1 ? "item" : "items"} · <strong className="text-slate-800 dark:text-slate-200">{formatMoney(o.total)}</strong>
                        </span>
                        <span>{timeLabel(o.createdAt)}</span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold">{METHOD[o.paymentMethod] ?? o.paymentMethod}</span>
                        {o.city && <span className="truncate">{o.city}</span>}
                        {o.phone && <span className="truncate">· {o.phone}</span>}
                      </div>

                      {(next || canCancel) && (
                        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                          {canCancel && (
                            <button
                              type="button"
                              disabled={Boolean(busy)}
                              onClick={() => void move(o, "cancelled")}
                              className="px-2.5 py-1.5 text-xs font-bold rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          )}
                          {next && (
                            <button
                              type="button"
                              disabled={Boolean(busy)}
                              onClick={() => void move(o, next)}
                              className="ms-auto inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 disabled:opacity-50"
                            >
                              {isBusy ? "Saving…" : NEXT_ACTION[o.orderStatus] ?? LABEL[next]}
                              {!isBusy && <span aria-hidden>›</span>}
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
                {!q && col.total > col.cards.length && (
                  <Link
                    href={`/admin/orders?status=${col.status}` as any}
                    className="block py-2 text-center text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    + {col.total - col.cards.length} more in list view
                  </Link>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
