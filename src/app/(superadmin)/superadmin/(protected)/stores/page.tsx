import React from "react";
import NativeSelect from "@/components/ui/NativeSelect";
import Link from "next/link";
import { searchAdminStores, type AdminStoresCursor } from "@/lib/firebase/repositories/stores";
import { DEFAULT_THEME } from "@/lib/firebase/repositories/themes";
import { STATUS_BADGE_CLASS } from "@/lib/superadmin/status-badge";
import StoreRowActions from "../StoreRowActions";
import type { StoreStatus } from "@/types/store";
import { PlusIcon, MagnifyingGlassIcon, FunnelIcon, ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";

import { getPlatformBaseUrl } from "@/lib/platform/base-url";
import { getStorefrontUrl, getStoreAdminUrl } from "@/lib/platform/tenant-url";
import { getStoreReturnRates } from "@/lib/finance/platform-analytics-service";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;
type StatusFilter = StoreStatus | "all";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

/** "premium-luxury" -> "Premium Luxury"; the built-in default shows as "Default". */
function themeLabel(themeId?: string): string {
  if (!themeId || themeId === DEFAULT_THEME.id) return "Default";
  return themeId.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDate(ms?: number): string {
  return ms ? new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";
}

function parseCursorStack(raw?: string): AdminStoresCursor[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => {
      const [tag, ...rest] = entry.split(":");
      const [value, id] = rest.join(":").split("_");
      if (!id) return null;
      return { value: tag === "n" ? Number(value) : value, id };
    })
    .filter((c): c is AdminStoresCursor => c !== null && (typeof c.value === "string" || Number.isFinite(c.value)));
}

function serializeCursorStack(stack: AdminStoresCursor[]): string {
  return stack.map((c) => `${typeof c.value === "number" ? "n" : "s"}:${c.value}_${c.id}`).join(",");
}

export default async function SuperAdminStoresPage({
  searchParams,
}: {
  searchParams: { q?: string; status?: string; cursor?: string };
}) {
  const q = searchParams.q?.trim() ?? "";
  const statusFilter = (["active", "suspended", "archived", "all"] as const).includes(
    searchParams.status as StatusFilter
  )
    ? (searchParams.status as StatusFilter)
    : undefined;

  const cursorStack = parseCursorStack(searchParams.cursor);
  const startAfter = cursorStack.length ? cursorStack[cursorStack.length - 1] : undefined;

  const [{ stores, total, hasMore }, returnRates] = await Promise.all([
    searchAdminStores({
      q,
      status: statusFilter,
      startAfter,
      pageSize: PAGE_SIZE,
    }),
    getStoreReturnRates().catch(() => []),
  ]);

  const rateMap = new Map(returnRates.map((r) => [r.storeId, r]));

  const lastStore = stores.length ? stores[stores.length - 1] : undefined;
  const lastCursorValue: string | number | undefined = q ? lastStore?.nameLower : lastStore?.createdAt;

  const buildHref = (patch: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    const merged = { q: searchParams.q, status: searchParams.status, ...patch };
    Object.entries(merged).forEach(([k, v]) => v && params.set(k, v));
    const qs = params.toString();
    return qs ? `/superadmin/stores?${qs}` : "/superadmin/stores";
  };

  const nextHref =
    hasMore && lastStore && lastCursorValue != null
      ? buildHref({ cursor: serializeCursorStack([...cursorStack, { value: lastCursorValue, id: lastStore.id }]) })
      : undefined;

  const prevHref = cursorStack.length
    ? buildHref({ cursor: serializeCursorStack(cursorStack.slice(0, -1)) || undefined })
    : undefined;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-900 dark:text-white tracking-tight">
            Store Directory <span className="ms-1 align-middle px-2 py-0.5 rounded-full text-xs font-semibold bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">{total}</span>
          </h1>
          <p className="mt-1 text-sm text-neutral-500">Manage tenant storefronts, access levels, and domain settings</p>
        </div>
        <Link
          prefetch={false}
          href={"/superadmin/new" as any}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-primary-6000 to-indigo-600 text-white font-bold text-sm shadow-md shadow-primary-6000/25 hover:shadow-lg hover:-translate-y-0.5 transition-all self-start sm:self-auto"
        >
          <PlusIcon className="w-4 h-4" />
          <span>Create Store</span>
        </Link>
      </div>

      {/* Filter & Search Bar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800/80 shadow-sm">
        <form className="flex flex-wrap items-center gap-3" action="/superadmin/stores">
          <div className="relative flex-1 min-w-[200px]">
            <MagnifyingGlassIcon className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search stores by name or slug..."
              className="w-full pl-10 pr-4 py-2 text-sm rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-950/50 text-neutral-900 dark:text-white placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-6000/50 transition-all"
            />
          </div>

          <div className="flex items-center gap-2">
            <FunnelIcon className="w-4 h-4 text-neutral-400 hidden sm:block" />
            <NativeSelect
              name="status"
              defaultValue={statusFilter ?? ""}
              className="px-3.5 py-2 text-sm rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-950/50 text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-6000/50 transition-all"
            >
              <option value="">Active + Suspended</option>
              <option value="all">All statuses</option>
              <option value="active">Active only</option>
              <option value="suspended">Suspended only</option>
              <option value="archived">Archived only</option>
            </NativeSelect>
          </div>

          <button
            type="submit"
            className="px-5 py-2 rounded-xl bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 font-bold text-sm hover:opacity-90 transition-opacity"
          >
            Apply
          </button>
        </form>
      </div>

      {/* Stores Data Table */}
      <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-neutral-200/80 dark:border-neutral-800/80 text-xs font-semibold text-neutral-500 dark:text-neutral-400 bg-neutral-50/70 dark:bg-neutral-950/50 whitespace-nowrap">
                <th className="py-3.5 px-3 pl-5">Store</th>
                <th className="py-3.5 px-3">Owner</th>
                <th className="py-3.5 px-3 hidden 2xl:table-cell">Theme</th>
                <th className="py-3.5 px-3">Status</th>
                <th className="py-3.5 px-3">Return rate</th>
                <th className="py-3.5 px-3">Created</th>
                <th className="py-3.5 px-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {stores.map((store) => {
                const rateInfo = rateMap.get(store.id);
                return (
                  <tr key={store.id} className="hover:bg-neutral-50/60 dark:hover:bg-neutral-800/30 transition-colors">
                    <td className="py-4 px-3 pl-5 min-w-[200px]">
                      <div className="flex items-center gap-3">
                        <span
                          aria-hidden
                          className="shrink-0 w-10 h-10 rounded-xl bg-gradient-to-br from-primary-500 to-indigo-600 text-white font-bold text-sm grid place-items-center shadow-sm"
                        >
                          {initials(store.name)}
                        </span>
                        <div className="min-w-0">
                          <Link
                            prefetch={false}
                            href={`/superadmin/${store.id}/edit` as any}
                            className="block font-semibold text-neutral-900 dark:text-white hover:text-primary-6000 dark:hover:text-primary-400 transition-colors truncate"
                          >
                            {store.name}
                          </Link>
                          <div className="mt-0.5 font-mono text-xs text-neutral-500">{store.slug}</div>
                          {/* Preview by path on the current platform domain - no subdomain DNS needed. */}
                          <div className="mt-1 flex items-center gap-3 text-xs whitespace-nowrap">
                            <a href={getStorefrontUrl(store, getPlatformBaseUrl())} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-primary-6000 dark:text-primary-400 hover:underline">
                              Storefront <ArrowTopRightOnSquareIcon className="w-3 h-3" />
                            </a>
                            <a href={getStoreAdminUrl(store, getPlatformBaseUrl())} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-primary-6000 dark:text-primary-400 hover:underline">
                              Admin <ArrowTopRightOnSquareIcon className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-3 text-neutral-700 dark:text-neutral-300 whitespace-nowrap">{store.ownerName || "—"}</td>
                    <td className="py-4 px-3 hidden 2xl:table-cell">
                      <span className="inline-block whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-medium bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                        {themeLabel(store.themeId)}
                      </span>
                    </td>
                    <td className="py-4 px-3">
                      <span className={`inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-full text-xs font-semibold capitalize ${STATUS_BADGE_CLASS[store.status]}`}>
                        <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden />
                        {store.status}
                      </span>
                    </td>
                    <td className="py-4 px-3 whitespace-nowrap">
                      {!rateInfo || rateInfo.totalOrders === 0 ? (
                        <span className="text-xs text-neutral-400">No orders</span>
                      ) : (
                        <span
                          title={`${rateInfo.returnRate}% of ${rateInfo.totalOrders} orders returned`}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                            rateInfo.risk === "critical"
                              ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400"
                              : rateInfo.risk === "warning"
                              ? "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400"
                              : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
                          }`}
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden />
                          {rateInfo.returnRate}%
                          <span className="font-normal opacity-70">of {rateInfo.totalOrders}</span>
                        </span>
                      )}
                    </td>
                    <td className="py-4 px-3 whitespace-nowrap">
                      <div className="text-xs font-medium text-neutral-700 dark:text-neutral-300">{formatDate(store.createdAt)}</div>
                      <div className="mt-0.5 text-[11px] text-neutral-400">Updated {formatDate(store.updatedAt)}</div>
                    </td>
                    <td className="py-4 px-3 pr-5 text-right">
                      <StoreRowActions id={store.id} status={store.status} />
                    </td>
                  </tr>
                );
              })}
              {!stores.length && (
                <tr>
                  <td colSpan={7} className="p-12 text-center text-neutral-500 space-y-2">
                    <p className="font-semibold text-base text-neutral-700 dark:text-neutral-300">No stores found</p>
                    <p className="text-xs">
                      {q ? "No stores match your search parameters." : "No stores have been created yet."}
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination Footer */}
      {(hasMore || cursorStack.length > 0) && (
        <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800/80 text-xs">
          <span className="text-neutral-500">
            Page {cursorStack.length + 1} ({total} total)
          </span>
          <div className="flex items-center gap-2">
            <Link
              prefetch={false}
              href={(prevHref ?? "#") as any}
              aria-disabled={!prevHref}
              className={`px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 font-medium ${
                !prevHref ? "pointer-events-none opacity-40" : "hover:bg-neutral-100 dark:hover:bg-neutral-800"
              }`}
            >
              Previous
            </Link>
            <Link
              prefetch={false}
              href={(nextHref ?? "#") as any}
              aria-disabled={!nextHref}
              className={`px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 font-medium ${
                !nextHref ? "pointer-events-none opacity-40" : "hover:bg-neutral-100 dark:hover:bg-neutral-800"
              }`}
            >
              Next
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}


