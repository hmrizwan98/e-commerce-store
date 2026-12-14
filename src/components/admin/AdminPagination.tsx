import React from "react";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { paginationSlots } from "@/shared/Pagination/Pagination";

/**
 * Admin list footer: page numbers on the LEFT (‹ 1 … 4 5 6 … 18 ›, never more
 * than 7 numbers - same window as the storefront), "Showing 21–40 of 312" on
 * the right. Left-aligned so the floating Store Assistant button (bottom-right)
 * never sits on top of the page numbers.
 *
 * hrefFor(page) builds each link, so a list can use cheap cursors for its
 * neighbours and plain ?page= for the rest.
 */
export default function AdminPagination({
  page,
  totalPages,
  total,
  pageSize,
  shown,
  hrefFor,
  label = "Pages",
  bare = false,
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  /** rows actually on this page */
  shown: number;
  hrefFor: (page: number) => string;
  label?: string;
  /** true when the list is not inside a card (no top border / tinted strip) */
  bare?: boolean;
}) {
  if (total <= 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = (page - 1) * pageSize + shown;

  return (
    <div
      className={`${
        bare ? "pt-1" : "px-4 sm:px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30"
      } flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 text-xs`}
    >
      {totalPages > 1 ? (
        <nav aria-label={label} className="flex flex-wrap items-center gap-1">
          <PageLink to={page > 1 ? hrefFor(page - 1) : null} label="Previous page">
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
                <PageLink key={s} to={hrefFor(s)} label={`Page ${s}`}>
                  {s}
                </PageLink>
              )
            ) : (
              <span key={s} className="w-6 text-center text-slate-400" aria-hidden="true">
                …
              </span>
            )
          )}
          <PageLink to={page < totalPages ? hrefFor(page + 1) : null} label="Next page">
            <ChevronRightIcon className="w-4 h-4" />
          </PageLink>
        </nav>
      ) : (
        <span />
      )}
      <p className="text-slate-500 dark:text-slate-400">
        Showing{" "}
        <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">
          {from}–{to}
        </span>{" "}
        of <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">{total}</span>
      </p>
    </div>
  );
}

function PageLink({ to, label, children }: { to: string | null; label: string; children: React.ReactNode }) {
  const cls =
    "min-w-[2rem] h-8 px-2 inline-flex items-center justify-center rounded-lg border font-bold tabular-nums transition-colors";
  if (!to) {
    return (
      <span
        aria-disabled="true"
        aria-label={label}
        className={`${cls} border-slate-100 dark:border-slate-800 text-slate-300 dark:text-slate-600`}
      >
        {children}
      </span>
    );
  }
  return (
    <Link
      prefetch={false}
      href={to as any}
      aria-label={label}
      className={`${cls} border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-indigo-300 hover:text-indigo-600 dark:hover:text-indigo-400`}
    >
      {children}
    </Link>
  );
}
