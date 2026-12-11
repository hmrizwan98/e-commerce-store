import React from "react";
import Link from "next/link";
import Image from "next/image";
import { getInventoryProducts } from "@/lib/firebase/repositories/products";
import { paginationSlots } from "@/shared/Pagination/Pagination";
import StockInput from "./StockInput";
import {
  ExclamationTriangleIcon,
  CubeIcon,
  CheckCircleIcon,
  XCircleIcon,
  MagnifyingGlassIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@heroicons/react/24/outline";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

type Filter = "all" | "in" | "low" | "out";
const FILTERS: Filter[] = ["all", "in", "low", "out"];

type SearchParams = { q?: string; filter?: string; page?: string };

/**
 * Inventory list. One Firestore query (same as before - name, sku, stock,
 * threshold, images only), then search / filter / pagination happen on the
 * server in memory, so changing page costs no extra reads beyond the page load
 * and the counts on the filter tabs are always exact.
 */
export default async function AdminInventoryPage({ searchParams = {} }: { searchParams?: SearchParams }) {
  const all = await getInventoryProducts();

  const q = (searchParams.q ?? "").trim();
  const filter: Filter = FILTERS.includes(searchParams.filter as Filter) ? (searchParams.filter as Filter) : "all";

  const threshold = (p: { lowStockThreshold?: number }) => p.lowStockThreshold ?? 5;
  const stateOf = (p: { stock: number; lowStockThreshold?: number }): Exclude<Filter, "all"> =>
    p.stock <= 0 ? "out" : p.stock <= threshold(p) ? "low" : "in";

  const counts = { all: all.length, in: 0, low: 0, out: 0 };
  for (const p of all) counts[stateOf(p)]++;

  const term = q.toLowerCase();
  const matches = all.filter(
    (p) =>
      (filter === "all" || stateOf(p) === filter) &&
      (!term || p.name?.toLowerCase().includes(term) || p.sku?.toLowerCase().includes(term))
  );

  const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const requested = parseInt(searchParams.page ?? "1", 10);
  const page = Math.min(Math.max(Number.isFinite(requested) ? requested : 1, 1), totalPages);
  const rows = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const from = matches.length ? (page - 1) * PAGE_SIZE + 1 : 0;
  const to = (page - 1) * PAGE_SIZE + rows.length;

  const href = (patch: Partial<{ q: string; filter: Filter; page: number }>) => {
    const next = { q, filter, page, ...patch };
    const sp = new URLSearchParams();
    if (next.q) sp.set("q", next.q);
    if (next.filter !== "all") sp.set("filter", next.filter);
    if (next.page > 1) sp.set("page", String(next.page));
    const s = sp.toString();
    return `/admin/inventory${s ? `?${s}` : ""}`;
  };

  const tabs: { key: Filter; label: string; dot: string }[] = [
    { key: "all", label: "All", dot: "bg-slate-400" },
    { key: "in", label: "In stock", dot: "bg-emerald-500" },
    { key: "low", label: "Low stock", dot: "bg-amber-500" },
    { key: "out", label: "Out of stock", dot: "bg-rose-500" },
  ];

  return (
    // pb-24: room below the footer so the floating Store Assistant button never covers the pagination.
    <div className="space-y-6 pb-24">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-slate-400">
            <span>CATALOG</span>
            <span>/</span>
            <span className="text-indigo-600 dark:text-indigo-400">INVENTORY</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-1 flex flex-wrap items-center gap-3">
            <span>Inventory Control</span>
            <span className="px-3 py-1 text-xs font-mono font-bold rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800">
              {counts.all} Tracked Items
            </span>
          </h1>
        </div>

        {counts.low + counts.out > 0 && (
          <Link
            href={href({ filter: counts.out > 0 ? "out" : "low", page: 1 }) as any}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-bold shrink-0 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors"
          >
            <ExclamationTriangleIcon className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {counts.out > 0 && `${counts.out} out of stock`}
              {counts.out > 0 && counts.low > 0 && " · "}
              {counts.low > 0 && `${counts.low} low on stock`}
            </span>
          </Link>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl shadow-xs overflow-hidden">
        {/* Toolbar: search + filter tabs with counts */}
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <form action="/admin/inventory" className="relative w-full lg:w-80">
            {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
            <MagnifyingGlassIcon className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search by product name or SKU…"
              className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </form>

          <div className="flex flex-wrap items-center gap-1.5">
            {tabs.map((t) => {
              const active = filter === t.key;
              return (
                <Link
                  key={t.key}
                  href={href({ filter: t.key, page: 1 }) as any}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-bold rounded-xl transition-all ${
                    active
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${active ? "bg-white" : t.dot}`} />
                  {t.label}
                  <span className={`tabular-nums ${active ? "text-white/80" : "text-slate-400"}`}>{counts[t.key]}</span>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-mono uppercase text-slate-400">
              <tr>
                <th className="py-3 px-4 font-bold">Product</th>
                <th className="py-3 px-4 font-bold hidden md:table-cell">SKU</th>
                <th className="py-3 px-4 font-bold">Stock</th>
                <th className="py-3 px-4 font-bold whitespace-nowrap hidden md:table-cell">Low alert at</th>
                <th className="py-3 px-4 font-bold whitespace-nowrap">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {rows.map((p) => {
                const imageUrl = typeof p.images?.[0] === "string" ? p.images[0] : undefined;
                const state = stateOf(p);

                return (
                  <tr key={p.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors group">
                    <td className="py-3 pl-4 pr-2 md:px-4 min-w-[9rem] md:min-w-[16rem]">
                      <div className="flex items-center gap-3">
                        <div className="hidden sm:flex w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 border border-slate-200/60 dark:border-slate-700/60 items-center justify-center">
                          {imageUrl ? (
                            <Image src={imageUrl} alt="" width={40} height={40} className="w-full h-full object-cover" />
                          ) : (
                            <CubeIcon className="w-5 h-5 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={`/admin/products/${p.id}/edit` as any}
                            title={p.name}
                            className="font-bold text-sm text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors line-clamp-2"
                          >
                            {p.name}
                          </Link>
                          <span className="text-[11px] text-slate-400 font-mono">
                            <span className="md:hidden">{p.sku ? `${p.sku} · ` : ""}</span>ID: {p.id.slice(0, 8)}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4 font-mono font-bold text-slate-500 whitespace-nowrap hidden md:table-cell">{p.sku || "—"}</td>

                    <td className="py-3 px-2 md:px-4 whitespace-nowrap">
                      {state === "out" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800">
                          <XCircleIcon className="w-3.5 h-3.5" />
                          Out of stock
                        </span>
                      ) : state === "low" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800">
                          <ExclamationTriangleIcon className="w-3.5 h-3.5" />
                          {p.stock} left
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/60 dark:border-emerald-800">
                          <CheckCircleIcon className="w-3.5 h-3.5" />
                          {p.stock} in stock
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap hidden md:table-cell">≤ {threshold(p)}</td>

                    <td className="py-3 pl-2 pr-4 md:px-4">
                      <StockInput id={p.id} stock={p.stock} />
                    </td>
                  </tr>
                );
              })}

              {!rows.length && (
                <tr>
                  <td colSpan={5} className="py-14 text-center text-slate-400 text-xs">
                    {counts.all === 0 ? (
                      "No inventory-tracked products yet."
                    ) : (
                      <>
                        No products match{q ? <> &ldquo;{q}&rdquo;</> : " this filter"}.{" "}
                        <Link href="/admin/inventory" className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline">
                          Clear filters
                        </Link>
                      </>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer: range + pagination */}
        {matches.length > 0 && (
          <div className="px-4 sm:px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <p className="text-slate-500 dark:text-slate-400">
              Showing <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">{from}–{to}</span> of{" "}
              <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">{matches.length}</span>
            </p>

            {totalPages > 1 && (
              <nav aria-label="Inventory pages" className="flex items-center gap-1">
                <PageLink to={page > 1 ? href({ page: page - 1 }) : null} label="Previous page">
                  <ChevronLeftIcon className="w-4 h-4" />
                </PageLink>
                {paginationSlots(page, totalPages).map((s) =>
                  typeof s === "number" ? (
                    s === page ? (
                      <span
                        key={s}
                        aria-current="page"
                        className="min-w-[2rem] h-8 px-2 inline-flex items-center justify-center rounded-lg bg-indigo-600 text-white font-bold tabular-nums"
                      >
                        {s}
                      </span>
                    ) : (
                      <PageLink key={s} to={href({ page: s })} label={`Page ${s}`}>
                        {s}
                      </PageLink>
                    )
                  ) : (
                    <span key={s} className="w-6 text-center text-slate-400" aria-hidden="true">
                      …
                    </span>
                  )
                )}
                <PageLink to={page < totalPages ? href({ page: page + 1 }) : null} label="Next page">
                  <ChevronRightIcon className="w-4 h-4" />
                </PageLink>
              </nav>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function PageLink({ to, label, children }: { to: string | null; label: string; children: React.ReactNode }) {
  const cls =
    "min-w-[2rem] h-8 px-2 inline-flex items-center justify-center rounded-lg border font-bold tabular-nums transition-colors";
  if (!to) {
    return (
      <span aria-disabled="true" aria-label={label} className={`${cls} border-slate-100 dark:border-slate-800 text-slate-300 dark:text-slate-600`}>
        {children}
      </span>
    );
  }
  return (
    <Link
      href={to as any}
      aria-label={label}
      className={`${cls} border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-indigo-300 hover:text-indigo-600 dark:hover:text-indigo-400`}
    >
      {children}
    </Link>
  );
}
