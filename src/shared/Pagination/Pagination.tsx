import React, { FC } from "react";
import twFocusClass from "@/utils/twFocusClass";
import Link from "next/link";
import type { Route } from "@/routers/types";

export interface PaginationProps {
  className?: string;
  currentPage: number;
  totalPages: number;
  buildHref: (page: number) => string;
}

type Slot = number | "gap-start" | "gap-end";

/**
 * Pages to show: always the first and last page, the current page and one
 * page on each side of it. Everything else collapses into "…". A gap of a
 * single page is shown as that page (a "…" standing for one number is
 * pointless). Result never exceeds 7 slots, however many pages exist:
 *   1 2 3 4 5 … 18   ·   1 … 8 9 10 … 18   ·   1 … 14 15 16 17 18
 */
export function paginationSlots(current: number, total: number): Slot[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  let start = Math.max(2, current - 1);
  let end = Math.min(total - 1, current + 1);
  // Near either edge keep the window 3 wide so the bar length stays steady.
  if (current <= 4) {
    start = 2;
    end = 5;
  } else if (current >= total - 3) {
    start = total - 4;
    end = total - 1;
  }

  const slots: Slot[] = [1];
  if (start > 2) slots.push("gap-start");
  for (let p = start; p <= end; p++) slots.push(p);
  if (end < total - 1) slots.push("gap-end");
  slots.push(total);
  return slots;
}

const base =
  "inline-flex h-9 min-w-[2.25rem] sm:h-11 sm:min-w-[2.75rem] px-1.5 sm:px-2 items-center justify-center rounded-full";
const idle = `${base} bg-white hover:bg-neutral-100 border border-neutral-200 text-neutral-700 dark:text-neutral-300 dark:bg-neutral-900 dark:hover:bg-neutral-800 dark:border-neutral-700 ${twFocusClass()}`;
const disabled = `${base} border border-neutral-200 text-neutral-300 dark:border-neutral-800 dark:text-neutral-600 cursor-not-allowed`;

const Arrow = ({ dir }: { dir: "prev" | "next" }) => (
  <svg
    className="w-4 h-4"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    aria-hidden="true"
  >
    <path
      d={dir === "prev" ? "M12.5 15 7.5 10l5-5" : "m7.5 15 5-5-5-5"}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const Pagination: FC<PaginationProps> = ({
  className = "",
  currentPage,
  totalPages,
  buildHref,
}) => {
  if (totalPages <= 1) return null;
  const current = Math.min(Math.max(1, currentPage), totalPages);
  const slots = paginationSlots(current, totalPages);

  const renderSlot = (slot: Slot) => {
    if (slot === "gap-start" || slot === "gap-end") {
      return (
        <span
          key={slot}
          className="inline-flex h-9 sm:h-11 w-5 sm:w-8 items-end justify-center pb-2 text-neutral-400 select-none"
          aria-hidden="true"
        >
          …
        </span>
      );
    }
    if (slot === current) {
      return (
        <span
          key={slot}
          aria-current="page"
          className={`${base} bg-primary-6000 text-white`}
        >
          {slot}
        </span>
      );
    }
    return (
      <Link
        key={slot}
        className={idle}
        href={buildHref(slot) as Route}
        aria-label={`Page ${slot}`}
      >
        {slot}
      </Link>
    );
  };

  const prevNext = (dir: "prev" | "next") => {
    const target = dir === "prev" ? current - 1 : current + 1;
    const label = dir === "prev" ? "Previous page" : "Next page";
    const text = dir === "prev" ? "Prev" : "Next";
    const inner =
      dir === "prev" ? (
        <>
          <Arrow dir="prev" />
          <span className="hidden md:inline ml-1">{text}</span>
        </>
      ) : (
        <>
          <span className="hidden md:inline mr-1">{text}</span>
          <Arrow dir="next" />
        </>
      );
    if (target < 1 || target > totalPages) {
      return (
        <span className={`${disabled} md:px-4`} aria-disabled="true" aria-label={label}>
          {inner}
        </span>
      );
    }
    return (
      <Link
        className={`${idle} md:px-4`}
        href={buildHref(target) as Route}
        aria-label={label}
        rel={dir}
      >
        {inner}
      </Link>
    );
  };

  return (
    <nav
      aria-label="Pagination"
      className={`nc-Pagination inline-flex flex-wrap items-center gap-0.5 sm:gap-1.5 text-sm sm:text-base font-medium ${className}`}
    >
      {prevNext("prev")}
      {slots.map(renderSlot)}
      {prevNext("next")}
    </nav>
  );
};

export default Pagination;
