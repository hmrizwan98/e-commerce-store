import React from "react";

const pulse = "animate-pulse bg-slate-200/80 dark:bg-slate-800 rounded";

export function SkeletonBar({ className = "" }: { className?: string }) {
  return <div className={`${pulse} ${className}`} />;
}

/** Generic "list of cards" page skeleton - matches the Products/Orders/Pages/etc. admin list layout. */
export function SkeletonListPage({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <SkeletonBar className="h-8 w-48" />
        <SkeletonBar className="h-10 w-32 rounded-full" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 flex items-center gap-4"
          >
            <SkeletonBar className="h-12 w-12 rounded-xl flex-shrink-0" />
            <div className="flex-1 space-y-2">
              <SkeletonBar className="h-4 w-1/3" />
              <SkeletonBar className="h-3 w-1/2" />
            </div>
            <SkeletonBar className="h-8 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

const card = "bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl";

/** Page title (+ optional subtitle) and an action button, as on every admin list page. */
function SkeletonHeader({ action = true, back = false }: { action?: boolean; back?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        {back && <SkeletonBar className="h-9 w-9 rounded-xl" />}
        <div className="space-y-2">
          <SkeletonBar className="h-7 w-44" />
          {!back && <SkeletonBar className="h-3 w-64 max-w-[50vw]" />}
        </div>
      </div>
      {action && <SkeletonBar className="h-10 w-32 rounded-xl" />}
    </div>
  );
}

/** Table list page (Products, Orders, Customers, Categories, Brands, Reviews): title, search /
 * filter bar, header row, rows with a thumbnail + text columns, pagination footer. */
export function SkeletonTablePage({ rows = 8, thumbs = true }: { rows?: number; thumbs?: boolean }) {
  return (
    <div className="space-y-6">
      <SkeletonHeader />
      <div className="flex flex-wrap gap-3">
        <SkeletonBar className="h-10 flex-1 min-w-[12rem] max-w-md rounded-xl" />
        <SkeletonBar className="h-10 w-28 rounded-xl" />
        <SkeletonBar className="h-10 w-28 rounded-xl" />
      </div>
      <div className={`${card} overflow-hidden`}>
        <div className="flex items-center gap-4 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <SkeletonBar className="h-3 w-24" />
          <SkeletonBar className="h-3 w-16 ml-auto" />
          <SkeletonBar className="h-3 w-16 hidden sm:block" />
          <SkeletonBar className="h-3 w-16 hidden md:block" />
        </div>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-3 border-b last:border-0 border-slate-100 dark:border-slate-800">
            {thumbs && <SkeletonBar className="h-10 w-10 rounded-lg shrink-0" />}
            <div className="flex-1 min-w-0 space-y-2">
              <SkeletonBar className="h-3.5 w-2/5" />
              <SkeletonBar className="h-3 w-1/4" />
            </div>
            <SkeletonBar className="h-3.5 w-16" />
            <SkeletonBar className="h-6 w-16 rounded-full hidden sm:block" />
            <SkeletonBar className="h-8 w-8 rounded-lg hidden md:block" />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between">
        <div className="flex gap-1.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonBar key={i} className="h-9 w-9 rounded-lg" />
          ))}
        </div>
        <SkeletonBar className="h-3 w-32" />
      </div>
    </div>
  );
}

/** Edit / New form page: back button + title, then field cards. `sidebar` adds the right-hand
 * Status / Organization column used by the product, blog post and page forms. */
export function SkeletonFormPage({ sidebar = false, sections = 2 }: { sidebar?: boolean; sections?: number }) {
  const field = (w = "w-full", tall = false) => (
    <div className="space-y-2">
      <SkeletonBar className="h-3 w-28" />
      <SkeletonBar className={`${tall ? "h-28" : "h-11"} ${w} rounded-xl`} />
    </div>
  );
  return (
    <div className="space-y-6">
      <SkeletonHeader back action={false} />
      <div className={sidebar ? "grid grid-cols-1 lg:grid-cols-3 gap-6" : "max-w-3xl"}>
        <div className={`space-y-6 ${sidebar ? "lg:col-span-2" : ""}`}>
          <div className={`${card} p-6 space-y-5`}>
            <SkeletonBar className="h-5 w-40" />
            {field()}
            {field()}
            {field("w-full", true)}
          </div>
          {Array.from({ length: Math.max(0, sections - 1) }).map((_, i) => (
            <div key={i} className={`${card} p-6 space-y-4`}>
              <SkeletonBar className="h-5 w-24" />
              <div className="flex gap-3">
                {Array.from({ length: 4 }).map((__, j) => (
                  <SkeletonBar key={j} className="h-24 w-24 rounded-xl" />
                ))}
              </div>
            </div>
          ))}
        </div>
        {sidebar && (
          <div className="space-y-6">
            <div className={`${card} p-6 space-y-5`}>
              <SkeletonBar className="h-5 w-20" />
              {field()}
              {field()}
            </div>
            <div className={`${card} p-6 space-y-4`}>
              <SkeletonBar className="h-5 w-32" />
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3">
                  <SkeletonBar className="h-5 w-5 rounded" />
                  <SkeletonBar className="h-3.5 w-28" />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Inventory: title + attention chip, stock tabs, search, then product rows with a stock box. */
export function SkeletonInventoryPage({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <SkeletonBar className="h-7 w-36" />
          <SkeletonBar className="h-3 w-72 max-w-[50vw]" />
        </div>
        <SkeletonBar className="h-10 w-44 rounded-2xl" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonBar key={i} className="h-9 w-24 rounded-full" />
        ))}
        <SkeletonBar className="h-10 w-64 rounded-xl ml-auto" />
      </div>
      <div className={`${card} overflow-hidden`}>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-3 border-b last:border-0 border-slate-100 dark:border-slate-800">
            <SkeletonBar className="h-10 w-10 rounded-lg shrink-0" />
            <div className="flex-1 min-w-0 space-y-2">
              <SkeletonBar className="h-3.5 w-2/5" />
              <SkeletonBar className="h-3 w-20" />
            </div>
            <SkeletonBar className="h-6 w-20 rounded-full hidden sm:block" />
            <SkeletonBar className="h-9 w-24 rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Messages inbox: search + tabs, then a message list beside the reading pane. */
export function SkeletonInboxPage() {
  return (
    <div className="space-y-6">
      <SkeletonHeader />
      <div className="flex flex-wrap gap-2">
        <SkeletonBar className="h-10 w-72 rounded-xl" />
        <SkeletonBar className="h-9 w-20 rounded-full" />
        <SkeletonBar className="h-9 w-24 rounded-full" />
      </div>
      <div className={`${card} grid grid-cols-1 lg:grid-cols-[22rem_1fr] overflow-hidden min-h-[60vh]`}>
        <div className="border-r border-slate-100 dark:border-slate-800">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-2">
              <div className="flex justify-between">
                <SkeletonBar className="h-3.5 w-32" />
                <SkeletonBar className="h-3 w-12" />
              </div>
              <SkeletonBar className="h-3 w-full" />
            </div>
          ))}
        </div>
        <div className="hidden lg:block p-6 space-y-4">
          <SkeletonBar className="h-6 w-48" />
          <SkeletonBar className="h-3 w-40" />
          <SkeletonBar className="h-3 w-full" />
          <SkeletonBar className="h-3 w-5/6" />
          <SkeletonBar className="h-3 w-2/3" />
        </div>
      </div>
    </div>
  );
}

/** Settings: title, the long tab strip, then a card of two-column fields + Save. */
export function SkeletonSettingsPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <SkeletonBar className="h-6 w-56 rounded-full" />
        <SkeletonBar className="h-9 w-64" />
        <SkeletonBar className="h-3 w-96 max-w-[70vw]" />
      </div>
      <div className={`${card} p-2 flex gap-2 overflow-hidden`}>
        {Array.from({ length: 9 }).map((_, i) => (
          <SkeletonBar key={i} className="h-9 w-24 rounded-xl shrink-0" />
        ))}
      </div>
      <div className={`${card} p-6 space-y-6`}>
        <div className="flex items-center gap-3">
          <SkeletonBar className="h-10 w-10 rounded-xl" />
          <div className="space-y-2">
            <SkeletonBar className="h-4 w-48" />
            <SkeletonBar className="h-3 w-72 max-w-[50vw]" />
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <SkeletonBar className="h-3 w-32" />
              <SkeletonBar className="h-11 w-full rounded-xl" />
            </div>
          ))}
        </div>
        <SkeletonBar className="h-10 w-32 rounded-full" />
      </div>
    </div>
  );
}

export function SkeletonDashboardPage() {
  return (
    <div className="space-y-6">
      <SkeletonBar className="h-8 w-56" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-3">
            <SkeletonBar className="h-3 w-20" />
            <SkeletonBar className="h-7 w-16" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6">
            <SkeletonBar className="h-4 w-32 mb-4" />
            <SkeletonBar className="h-56 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

const detailCard = "bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 shadow-xs";

/** Order detail skeleton - same card layout as orders/[id]/page.tsx (header card, then a
 * 7/5 two-column grid: items / address / timeline on the left, verification + manage order
 * on the right) so the page doesn't jump when it loads. */
export function SkeletonOrderDetailPage() {
  return (
    <div className="w-full space-y-6">
      <div className={`${detailCard} flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <SkeletonBar className="h-7 w-40 rounded-xl" />
            <SkeletonBar className="h-4 w-28" />
          </div>
          <SkeletonBar className="h-8 w-64" />
        </div>
        <SkeletonBar className="h-7 w-36 rounded-full" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          <div className={detailCard}>
            <div className="flex justify-between mb-5">
              <SkeletonBar className="h-5 w-36" />
              <SkeletonBar className="h-4 w-28" />
            </div>
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="flex justify-between items-center py-3.5">
                <div className="space-y-2">
                  <SkeletonBar className="h-4 w-48" />
                  <SkeletonBar className="h-3 w-32" />
                </div>
                <SkeletonBar className="h-4 w-20" />
              </div>
            ))}
            <div className="mt-4 pt-4 space-y-3">
              <SkeletonBar className="h-3 w-full" />
              <SkeletonBar className="h-3 w-full" />
              <SkeletonBar className="h-5 w-full" />
            </div>
          </div>
          <div className={detailCard}>
            <SkeletonBar className="h-5 w-56 mb-4" />
            <div className="p-4 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-2.5">
              <SkeletonBar className="h-4 w-40" />
              <SkeletonBar className="h-3 w-32" />
              <SkeletonBar className="h-3 w-64" />
              <SkeletonBar className="h-3 w-48" />
            </div>
          </div>
          <div className={detailCard}>
            <SkeletonBar className="h-5 w-48 mb-4" />
            <SkeletonBar className="h-11 w-full rounded-xl" />
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className={detailCard}>
            <div className="flex justify-between mb-5">
              <SkeletonBar className="h-5 w-40" />
              <SkeletonBar className="h-6 w-28 rounded-lg" />
            </div>
            <SkeletonBar className="h-7 w-32 rounded-full mb-3" />
            <SkeletonBar className="h-4 w-64 mb-4" />
            <div className="p-4 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-2.5 mb-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <SkeletonBar key={i} className="h-3 w-full" />
              ))}
            </div>
            <div className="grid grid-cols-4 gap-2 mb-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <SkeletonBar key={i} className="h-12 rounded-xl" />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <SkeletonBar className="h-11 rounded-xl" />
              <SkeletonBar className="h-11 rounded-xl" />
            </div>
          </div>
          <div className={detailCard}>
            <SkeletonBar className="h-5 w-36 mb-5" />
            <div className="space-y-4">
              <SkeletonBar className="h-10 w-full rounded-xl" />
              <SkeletonBar className="h-10 w-full rounded-xl" />
              <SkeletonBar className="h-10 w-full rounded-xl" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
