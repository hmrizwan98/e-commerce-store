import { formatMoney } from "@/lib/currency/format";
import React from "react";
import { getGeneralSettings } from "@/lib/firebase/repositories/site-settings";
import Link from "next/link";
import AdminPagination from "@/components/admin/AdminPagination";
import {
  getCustomersPage,
  getGuestCustomers,
  getCustomerCount,
  type CustomersPageCursor,
  type GuestCustomer,
} from "@/lib/firebase/repositories/customers";

export const dynamic = "force-dynamic";

const STATUS_BADGE_CLASS: Record<string, string> = {
  active: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/60",
  blocked: "bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800/60",
  deleted: "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200/60 dark:border-slate-700/60",
  guest: "bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800/60",
};

const PAGE_SIZE = 25;

/** URL cursor "<createdAtMillis>_<uid>" for the neighbour pages (cheap reads). */
function parseCursor(raw?: string): CustomersPageCursor | undefined {
  if (!raw) return undefined;
  const cut = raw.indexOf("_");
  const createdAt = Number(raw.slice(0, cut));
  const id = raw.slice(cut + 1);
  return cut > 0 && Number.isFinite(createdAt) && id ? { createdAt, id } : undefined;
}

export default async function AdminCustomersPage({
  searchParams,
}: {
  searchParams: { page?: string; after?: string; before?: string };
}) {
  const requestedPage = Math.max(1, parseInt(searchParams.page ?? "1", 10) || 1);
  const totalCount = await getCustomerCount();
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const isFirstPage = page === 1;

  // Guest rows are derived from recent orders, not paginated themselves - they only
  // appear alongside page 1 so they are not repeated on every page.
  const [{ customers }, guests, general] = await Promise.all([
    getCustomersPage({
      limit: PAGE_SIZE,
      total: totalCount,
      page,
      startAfter: page > 1 ? parseCursor(searchParams.after) : undefined,
      endBefore: page > 1 ? parseCursor(searchParams.before) : undefined,
    }),
    isFirstPage ? getGuestCustomers() : Promise.resolve([] as GuestCustomer[]),
    getGeneralSettings(),
  ]);

  const cursorOf = (c?: (typeof customers)[number]) =>
    c?.createdAt != null ? `${c.createdAt}_${c.uid}` : undefined;
  const hrefForPage = (n: number) => {
    const sp = new URLSearchParams();
    if (n > 1) sp.set("page", String(n));
    if (n === page + 1 && cursorOf(customers[customers.length - 1])) sp.set("after", cursorOf(customers[customers.length - 1])!);
    if (n === page - 1 && n > 1 && cursorOf(customers[0])) sp.set("before", cursorOf(customers[0])!);
    const qs = sp.toString();
    return `/admin/customers${qs ? `?${qs}` : ""}`;
  };

  const rows = [
    ...customers.map((c) => ({
      id: c.uid,
      displayName: c.displayName,
      email: c.email,
      orderCount: c.orderCount ?? 0,
      totalSpend: c.totalSpend ?? 0,
      createdAt: c.createdAt,
      status: c.status ?? "active",
    })),
    ...guests.map((g) => ({
      id: g.uid,
      displayName: g.displayName,
      email: g.email,
      orderCount: g.orderCount,
      totalSpend: g.totalSpend,
      createdAt: g.createdAt,
      status: "guest" as const,
    })),
  ].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));

  return (
    <div className="space-y-6 pb-24">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-50 dark:bg-primary-950/40 border border-primary-200 dark:border-primary-800/60 text-primary-600 dark:text-primary-400 text-xs font-semibold uppercase tracking-wider mb-2">
            👥 CRM & Audience
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
            <span>Customers</span>
            <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
              ({totalCount})
            </span>
            {isFirstPage && guests.length > 0 && (
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200/60 dark:border-amber-800/60 font-medium">
                +{guests.length} guest checkout{guests.length === 1 ? "" : "s"}
              </span>
            )}
          </h1>
        </div>
        <Link
          prefetch={false}
          href={"/admin/customers/export" as any}
          className="inline-flex items-center justify-center px-4 py-2 rounded-full border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold shadow-sm transition-all"
        >
          📥 Export CSV
        </Link>
      </div>

      <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800/80 rounded-3xl shadow-xl shadow-slate-900/5 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200/80 dark:border-slate-800/80 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50/50 dark:bg-slate-800/40">
                <th className="p-4 pl-6">Name</th>
                <th className="p-4">Email</th>
                <th className="p-4">Status</th>
                <th className="p-4">Orders</th>
                <th className="p-4">Total Spend</th>
                <th className="p-4 pr-6">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                  <td className="p-4 pl-6 font-medium text-slate-900 dark:text-slate-100">
                    <Link prefetch={false} href={`/admin/customers/${r.id}` as any} className="hover:text-primary-600 dark:hover:text-primary-400 transition-colors">
                      {r.displayName || "—"}
                    </Link>
                  </td>
                  <td className="p-4 text-slate-500 dark:text-slate-400 font-mono text-xs">{r.email}</td>
                  <td className="p-4">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border capitalize ${STATUS_BADGE_CLASS[r.status]}`}>
                      {r.status}
                    </span>
                  </td>
                  <td className="p-4 text-slate-700 dark:text-slate-300 font-medium">{r.orderCount}</td>
                  <td className="p-4 font-semibold text-slate-900 dark:text-slate-100">{formatMoney(r.totalSpend, general)}</td>
                  <td className="p-4 pr-6 text-slate-500 dark:text-slate-400 text-xs">
                    {r.createdAt ? new Date(r.createdAt).toLocaleDateString() : "—"}
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-slate-500 dark:text-slate-400">
                    <div className="text-3xl mb-2">👥</div>
                    <p className="font-medium">No customers found.</p>
                    <p className="text-xs text-slate-400 mt-1">Registered accounts and guest checkouts will appear here.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <AdminPagination
        bare
        page={page}
        totalPages={totalPages}
        total={totalCount}
        pageSize={PAGE_SIZE}
        shown={customers.length}
        hrefFor={hrefForPage}
        label="Customer pages"
      />
    </div>
  );
}
