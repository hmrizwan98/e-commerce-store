import React from "react";

/**
 * The card around the filter sidebar - shared by /collection and /collection-2 so both pages
 * look and scroll the same. Desktop: pinned under the header and never taller than the screen
 * (a long filter list scrolls inside the card, every filter stays reachable while the products
 * scroll). Phones: a normal block above the grid.
 */
export default function FilterSidebarPanel({ children }: { children: React.ReactNode }) {
  return (
    <div className="lg:sticky lg:top-28 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto lg:overscroll-contain [scrollbar-width:thin] bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-100 dark:border-slate-800 shadow-[0_4px_24px_-4px_rgba(0,0,0,0.06)]">
      {children}
    </div>
  );
}
