"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  ArrowPathIcon,
  BuildingStorefrontIcon,
  CheckBadgeIcon,
  FunnelIcon,
  MagnifyingGlassIcon,
  Squares2X2Icon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import {
  HHC_ESTIMATED_ORDER_COST,
  lowPriceWarning,
  sellingPrice,
  type HhcCategory,
  type HhcSupplier,
  type MarkupType,
} from "@/lib/integrations/hhc/hhc-data";
import {
  getHhcCategoriesAction,
  getHhcSuppliersAction,
  importHhcProductAction,
  searchHhcProductsAction,
  type HhcCatalogItem,
} from "./actions";
import FilterCombobox, { storeCategoryOptions, type ComboOption, type StoreCategory } from "./FilterCombobox";

const rs = (n: number) => `Rs.${Math.round(n).toLocaleString()}`;
const field =
  "w-full h-11 px-3 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 focus:outline-none focus:ring-2 focus:ring-primary-500/40 focus:border-primary-500";

type Sort = "" | "newest" | "price_asc" | "price_desc" | "name";
type Filters = {
  search: string;
  categoryId: string;
  supplierId: string;
  sort: Sort;
};

const SORTS: { value: Sort; label: string }[] = [
  { value: "", label: "Recommended" },
  { value: "newest", label: "Newest first" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "name", label: "Name A-Z" },
];

function hhcCategoryOptions(categories: HhcCategory[]): ComboOption[] {
  return categories.flatMap((c) => [
    {
      value: String(c.id),
      label: c.name,
      hint: c.children.length
        ? `All ${c.children.length} sub-categor${c.children.length === 1 ? "y" : "ies"}`
        : undefined,
      group: String(c.id),
    },
    ...c.children.map((s) => ({
      value: String(s.id),
      label: s.name,
      hint: `in ${c.name}`,
      group: String(c.id),
      indent: true,
    })),
  ]);
}

function supplierOptions(suppliers: HhcSupplier[]): ComboOption[] {
  return suppliers.map((s) => ({
    value: String(s.id),
    label: s.name,
    hint: [
      s.city,
      s.productCount !== undefined
        ? `${s.productCount} product${s.productCount === 1 ? "" : "s"}`
        : "",
      s.deliveryRate !== undefined ? `${s.deliveryRate}% delivered` : "",
    ]
      .filter(Boolean)
      .join(" · "),
  }));
}

// ---------------------------------------------------------------------------------------------
// Import window
// ---------------------------------------------------------------------------------------------

function ImportDialog({
  item,
  categories,
  categoryId,
  onCategory,
  onDone,
  onClose,
}: {
  item: HhcCatalogItem | null;
  categories: ComboOption[];
  categoryId: string;
  onCategory: (id: string) => void;
  onDone: (hhcId: number, productId: string) => void;
  onClose: () => void;
}) {
  const [type, setType] = useState<MarkupType>("percent");
  const [value, setValue] = useState("40");
  const [status, setStatus] = useState<"draft" | "active">("draft");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => setError(null), [item?.id]);
  // Rendered inside the admin layout (not portalled) so it keeps the admin theme colours.
  // Escape closes; focus moves into the window and the page behind doesn't scroll.
  // Latest values for the key handler without re-running the effect (which would steal focus).
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  closeRef.current = onClose;
  busyRef.current = busy;
  const openId = item?.id;
  useEffect(() => {
    if (openId === undefined) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !busyRef.current)
        closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [openId]);

  const markup = Number(value);
  const valid = value.trim() !== "" && Number.isFinite(markup) && markup >= 0;
  const price =
    item && valid
      ? sellingPrice(item.wholesalePrice, { type, value: markup })
      : null;
  const warning =
    item && price !== null ? lowPriceWarning(price, item.wholesalePrice) : null;
  const presets =
    type === "percent" ? [30, 50, 80, 100] : [300, 500, 800, 1000];

  async function run() {
    if (!item) return;
    setBusy(true);
    setError(null);
    try {
      const r = await importHhcProductAction({
        hhcProductId: item.id,
        pricing: { type, value: markup },
        status,
        categoryId: categoryId || undefined,
      });
      if (!r.success) return setError(r.error);
      r.warnings.forEach((w) => toast(w, { icon: "⚠️", duration: 7000 }));
      toast.success(
        status === "active"
          ? "Imported and live in your store"
          : "Imported as draft",
      );
      onDone(item.id, r.productId);
    } finally {
      setBusy(false);
    }
  }

  return (
    item && (
      <div className="fixed inset-0 z-[100]">
        <div
          className="absolute inset-0 bg-neutral-950/50 backdrop-blur-[2px]"
          aria-hidden="true"
          onClick={() => !busy && onClose()}
        />
        <div className="absolute inset-0 overflow-y-auto pointer-events-none">
          <div className="flex min-h-full items-end sm:items-center justify-center p-0 sm:p-4">
            <div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="hhc-import-title"
              tabIndex={-1}
              className="pointer-events-auto w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white dark:bg-neutral-900 shadow-2xl outline-none"
            >
              {
                <>
                  <div className="flex gap-4 p-5 border-b border-neutral-100 dark:border-neutral-800">
                    <div className="w-20 h-20 shrink-0 rounded-xl overflow-hidden bg-neutral-100 dark:bg-neutral-800">
                      {item.thumbnail && (
                        // eslint-disable-next-line @next/next/no-img-element -- supplier CDN image, admin-only preview
                        <img
                          src={item.thumbnail}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3
                        id="hhc-import-title"
                        className="font-semibold leading-snug line-clamp-2"
                      >
                        {item.name}
                      </h3>
                      <p className="text-sm text-neutral-500 mt-1">
                        HHC cost{" "}
                        <strong className="text-neutral-900 dark:text-neutral-100">
                          {rs(item.wholesalePrice)}
                        </strong>
                        {item.suggestedPrice
                          ? ` · suggested ${rs(item.suggestedPrice)}`
                          : ""}
                      </p>
                      {item.supplierName && (
                        <p className="text-xs text-neutral-500 mt-0.5 truncate">
                          {item.supplierName}
                          {item.supplierCity ? `, ${item.supplierCity}` : ""}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={onClose}
                      disabled={busy}
                      aria-label="Close"
                      className="self-start p-1 rounded-lg text-neutral-400 hover:text-neutral-700"
                    >
                      <XMarkIcon className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="p-5 space-y-5 text-sm">
                    <div>
                      <p className="font-medium mb-2">
                        Your profit on top of HHC&apos;s cost
                      </p>
                      <div className="flex gap-2">
                        <div
                          className="inline-flex rounded-xl border border-neutral-200 dark:border-neutral-700 p-1"
                          role="group"
                          aria-label="Markup type"
                        >
                          {(["percent", "fixed"] as const).map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => {
                                setType(t);
                                setValue(t === "percent" ? "40" : "500");
                              }}
                              className={`px-3 py-1.5 rounded-lg ${type === t ? "bg-primary-6000 text-white" : "text-neutral-600 dark:text-neutral-300"}`}
                            >
                              {t === "percent" ? "%" : "Rs."}
                            </button>
                          ))}
                        </div>
                        <input
                          className={`${field} flex-1`}
                          type="number"
                          min={0}
                          inputMode="decimal"
                          value={value}
                          onChange={(e) => setValue(e.target.value)}
                          aria-label="Markup value"
                        />
                      </div>
                      <div className="flex flex-wrap gap-2 mt-2">
                        {presets.map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setValue(String(p))}
                            className={`px-3 py-1 rounded-full border text-xs ${
                              Number(value) === p
                                ? "border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300"
                                : "border-neutral-200 dark:border-neutral-700"
                            }`}
                          >
                            {type === "percent" ? `+${p}%` : `+Rs.${p}`}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl bg-neutral-50 dark:bg-neutral-800/60 p-4 space-y-3">
                      <div className="flex items-end justify-between gap-3">
                        <div>
                          <p className="text-neutral-500 text-xs">Customer pays</p>
                          <p className="text-2xl font-semibold">{price !== null ? rs(price) : "-"}</p>
                        </div>
                        {price !== null && (
                          <div className="text-right">
                            <p className="text-neutral-500 text-xs">Your estimated profit</p>
                            <p className={`text-2xl font-semibold ${price - item.wholesalePrice - HHC_ESTIMATED_ORDER_COST > 0 ? "text-green-700" : "text-red-600"}`}>
                              ~{rs(price - item.wholesalePrice - HHC_ESTIMATED_ORDER_COST)}
                            </p>
                          </div>
                        )}
                      </div>
                      {price !== null && (
                        <dl className="text-xs space-y-1 border-t border-neutral-200 dark:border-neutral-700 pt-3">
                          <div className="flex justify-between gap-3">
                            <dt className="text-neutral-500">Customer pays</dt>
                            <dd>{rs(price)}</dd>
                          </div>
                          <div className="flex justify-between gap-3">
                            <dt className="text-neutral-500">− HHC product cost (wholesale)</dt>
                            <dd>{rs(item.wholesalePrice)}</dd>
                          </div>
                          <div className="flex justify-between gap-3">
                            <dt className="text-neutral-500">− HHC delivery + packing (estimate: courier ~Rs.150, packing ~Rs.100)</dt>
                            <dd className="shrink-0">~{rs(HHC_ESTIMATED_ORDER_COST)}</dd>
                          </div>
                          <div className="flex justify-between gap-3 font-medium border-t border-neutral-200 dark:border-neutral-700 pt-1">
                            <dt>= Your estimated profit per order</dt>
                            <dd>~{rs(price - item.wholesalePrice - HHC_ESTIMATED_ORDER_COST)}</dd>
                          </div>
                          <p className="text-neutral-500 pt-1">
                            Estimate for one item to a normal city. A delivery fee you charge the customer is added to your profit. The exact amount shows on the order page
                            (Check HHC cost) before you send it.
                          </p>
                        </dl>
                      )}
                    </div>
                    {item.type === "variable" && (
                      <p className="text-xs text-neutral-500 -mt-3">
                        Each size/colour is priced from its own HHC cost.
                      </p>
                    )}
                    {warning && (
                      <p className="text-amber-700 text-xs -mt-2">{warning}</p>
                    )}

                    <div>
                      <p className="font-medium mb-2">Category in your store</p>
                      <FilterCombobox
                        label="Category"
                        placeholder="No category (choose later)"
                        options={categories}
                        value={categoryId}
                        onChange={onCategory}
                        emptyText="No categories - create them in Catalog → Categories"
                      />
                      {!categoryId && (
                        <p className="text-xs text-neutral-500 mt-1">
                          Without a category the product still shows in your
                          shop and search, but not on category pages or menus.
                        </p>
                      )}
                    </div>

                    <div>
                      <p className="font-medium mb-2">Status</p>
                      <div
                        className="grid grid-cols-2 gap-2"
                        role="radiogroup"
                        aria-label="Status"
                      >
                        {(
                          [
                            [
                              "draft",
                              "Save as draft",
                              "Review before it goes live",
                            ],
                            ["active", "Publish now", "Visible in your shop"],
                          ] as const
                        ).map(([v, title, sub]) => (
                          <button
                            key={v}
                            type="button"
                            role="radio"
                            aria-checked={status === v}
                            onClick={() => setStatus(v)}
                            className={`text-left rounded-xl border p-3 ${status === v ? "border-primary-500 ring-2 ring-primary-500/30" : "border-neutral-200 dark:border-neutral-700"}`}
                          >
                            <span className="block font-medium">{title}</span>
                            <span className="block text-xs text-neutral-500">
                              {sub}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {error && (
                      <p
                        className="text-red-600 text-sm rounded-lg bg-red-50 dark:bg-red-900/20 px-3 py-2"
                        role="alert"
                      >
                        {error}
                      </p>
                    )}
                  </div>

                  <div className="flex gap-2 p-5 pt-0">
                    <button
                      type="button"
                      onClick={onClose}
                      disabled={busy}
                      className="px-5 h-11 rounded-xl border border-neutral-200 dark:border-neutral-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy || !valid}
                      onClick={run}
                      className="flex-1 h-11 rounded-xl bg-primary-6000 text-white font-medium disabled:opacity-50"
                    >
                      {busy ? "Importing…" : "Import"}
                    </button>
                  </div>
                </>
              }
            </div>
          </div>
        </div>
      </div>
    )
  );
}

// ---------------------------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------------------------

function SkeletonCard() {
  return (
    <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden animate-pulse">
      <div className="aspect-[4/5] bg-neutral-100 dark:bg-neutral-800" />
      <div className="p-3 space-y-2">
        <div className="h-3 rounded bg-neutral-100 dark:bg-neutral-800" />
        <div className="h-3 w-2/3 rounded bg-neutral-100 dark:bg-neutral-800" />
        <div className="h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 mt-3" />
      </div>
    </div>
  );
}

function ProductCard({
  item,
  onImport,
}: {
  item: HhcCatalogItem;
  onImport: () => void;
}) {
  const inStock = item.quantity > 0;
  return (
    <div className="group rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden flex flex-col hover:shadow-lg transition-shadow">
      <div className="relative aspect-[4/5] bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
        {item.thumbnail && (
          // eslint-disable-next-line @next/next/no-img-element -- supplier CDN image, admin-only preview
          <img
            src={item.thumbnail}
            alt={item.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
        )}
        <span
          className={`absolute top-2 left-2 rounded-full bg-white/90 dark:bg-neutral-900/80 px-2 py-0.5 text-[11px] font-medium ${inStock ? "text-green-700" : "text-red-600"}`}
        >
          {inStock ? `${item.quantity} in stock` : "Out of stock"}
        </span>
        {item.importedProductId && (
          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-green-600 text-white px-2 py-0.5 text-[11px] font-medium">
            <CheckBadgeIcon className="w-3.5 h-3.5" /> In your store
          </span>
        )}
      </div>
      <div className="p-3 flex-1 flex flex-col gap-1">
        <p className="text-sm font-medium leading-snug line-clamp-2 min-h-[2.5rem]">
          {item.name}
        </p>
        <p className="text-xs text-neutral-500 truncate">
          {[item.supplierName, item.supplierCity].filter(Boolean).join(" · ") ||
            "HHC supplier"}
          {item.type === "variable" ? ` · ${item.variationCount} options` : ""}
        </p>
        <div className="flex items-baseline gap-2 mt-1">
          <span className="text-base font-semibold">
            {rs(item.wholesalePrice)}
          </span>
          <span className="text-[11px] text-neutral-500">HHC cost</span>
        </div>
        {(item.suggestedPrice || item.pdr !== undefined) && (
          <p className="text-[11px] text-neutral-500">
            {item.suggestedPrice ? `Sells for ~${rs(item.suggestedPrice)}` : ""}
            {item.suggestedPrice && item.pdr !== undefined ? " · " : ""}
            {item.pdr !== undefined ? `${item.pdr}% delivered` : ""}
          </p>
        )}
        <div className="mt-auto pt-3">
          {item.importedProductId ? (
            <Link
              prefetch={false}
              href={`/admin/products/${item.importedProductId}/edit` as never}
              className="block text-center h-10 leading-10 rounded-xl border border-green-600 text-green-700 text-sm font-medium"
            >
              Imported - edit product
            </Link>
          ) : (
            <button
              type="button"
              onClick={onImport}
              className="w-full h-10 rounded-xl bg-primary-6000 text-white text-sm font-medium hover:opacity-90"
            >
              Import to my store
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function HhcCatalog({
  categories: storeCategories,
}: {
  categories: StoreCategory[];
}) {
  const storeCatOptions = useMemo(
    () => storeCategoryOptions(storeCategories),
    [storeCategories],
  );
  // Remembered between imports so a batch of similar products goes to the same category.
  const [lastCategory, setLastCategory] = useState("");

  const [hhcCategories, setHhcCategories] = useState<HhcCategory[] | null>(
    null,
  );
  const [suppliers, setSuppliers] = useState<HhcSupplier[] | null>(null);
  const [supplierTotal, setSupplierTotal] = useState(0);
  const [listsError, setListsError] = useState<string | null>(null);

  const [filters, setFilters] = useState<Filters>({
    search: "",
    categoryId: "",
    supplierId: "",
    sort: "",
  });
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<HhcCatalogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [perPage, setPerPage] = useState(24);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState<HhcCatalogItem | null>(null);

  const catOptions = useMemo(
    () => hhcCategoryOptions(hhcCategories ?? []),
    [hhcCategories],
  );
  const supOptions = useMemo(
    () => supplierOptions(suppliers ?? []),
    [suppliers],
  );

  async function load(p: number, f: Filters) {
    setLoading(true);
    setError(null);
    try {
      const r = await searchHhcProductsAction({
        search: f.search,
        categoryId: f.categoryId ? Number(f.categoryId) : undefined,
        supplierId: f.supplierId ? Number(f.supplierId) : undefined,
        sort: f.sort || undefined,
        page: p,
      });
      if (!r.success) return setError(r.error);
      setItems(r.items);
      setTotal(r.total);
      setPerPage(r.perPage || 24);
      setPage(r.page);
    } finally {
      setLoading(false);
    }
  }

  /** Change one or more filters and reload from page 1. */
  function apply(patch: Partial<Filters>) {
    const next = { ...filters, ...patch };
    setFilters(next);
    void load(1, next);
  }

  async function loadLists() {
    setListsError(null);
    const [c, s] = await Promise.all([
      getHhcCategoriesAction(),
      getHhcSuppliersAction(),
    ]);
    setHhcCategories(c.success ? c.categories : []);
    if (s.success) {
      setSuppliers(
        [...s.suppliers].sort(
          (a, b) => (b.productCount ?? 0) - (a.productCount ?? 0),
        ),
      );
      setSupplierTotal(s.total);
    } else setSuppliers([]);
    if (!c.success) setListsError(c.error);
    else if (!s.success) setListsError(s.error);
  }

  useEffect(() => {
    void loadLists();
    void load(1, filters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pages = Math.max(1, Math.ceil(total / (perPage || 24)));
  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (filters.search)
    chips.push({
      key: "search",
      label: `“${filters.search}”`,
      clear: () => apply({ search: "" }),
    });
  if (filters.categoryId)
    chips.push({
      key: "cat",
      label:
        catOptions.find((o) => o.value === filters.categoryId)?.label ??
        "Category",
      clear: () => apply({ categoryId: "" }),
    });
  if (filters.supplierId)
    chips.push({
      key: "sup",
      label:
        supOptions.find((o) => o.value === filters.supplierId)?.label ??
        "Supplier",
      clear: () => apply({ supplierId: "" }),
    });
  const moreSuppliers = suppliers !== null && supplierTotal > suppliers.length;

  return (
    <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl">
      <div className="p-5 border-b border-neutral-100 dark:border-neutral-800 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">Browse HHC products</h2>
            <p className="text-sm text-neutral-500">
              Find a product, set your profit and import it. Images stay on HHC,
              so no storage is used.
            </p>
          </div>
          {!loading && !error && (
            <p className="text-sm text-neutral-500">
              {total.toLocaleString()} products
            </p>
          )}
        </div>

        <form
          className="grid gap-2 grid-cols-1 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_170px_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            void load(1, filters);
          }}
        >
          <div className="relative sm:col-span-2 xl:col-span-1">
            <MagnifyingGlassIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              className={`${field} pl-9`}
              placeholder="Search products, e.g. kurti, watch"
              value={filters.search}
              onChange={(e) =>
                setFilters({ ...filters, search: e.target.value })
              }
              aria-label="Search HHC products"
            />
          </div>
          <FilterCombobox
            label="HHC category"
            placeholder="All categories"
            icon={<Squares2X2Icon className="w-4 h-4" />}
            options={catOptions}
            value={filters.categoryId}
            onChange={(v) => apply({ categoryId: v })}
            loading={hhcCategories === null}
            emptyText="No category matches"
          />
          <FilterCombobox
            label="Supplier"
            placeholder="All suppliers"
            icon={<BuildingStorefrontIcon className="w-4 h-4" />}
            options={supOptions}
            value={filters.supplierId}
            onChange={(v) => apply({ supplierId: v })}
            loading={suppliers === null}
            emptyText="No supplier matches"
          />
          <select
            className={field}
            value={filters.sort}
            onChange={(e) => apply({ sort: e.target.value as Sort })}
            aria-label="Sort"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="h-11 px-6 rounded-xl bg-primary-6000 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5"
          >
            <MagnifyingGlassIcon className="w-4 h-4" /> Search
          </button>
        </form>

        {(chips.length > 0 || listsError || moreSuppliers) && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {chips.length > 0 && (
              <FunnelIcon className="w-4 h-4 text-neutral-400" />
            )}
            {chips.map((c) => (
              <span
                key={c.key}
                className="inline-flex items-center gap-1 rounded-full bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 pl-3 pr-1 py-1"
              >
                {c.label}
                <button
                  type="button"
                  onClick={c.clear}
                  aria-label={`Remove ${c.label}`}
                  className="p-0.5 rounded-full hover:bg-primary-100 dark:hover:bg-primary-800"
                >
                  <XMarkIcon className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
            {chips.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  apply({ search: "", categoryId: "", supplierId: "" })
                }
                className="underline text-neutral-500"
              >
                Clear all
              </button>
            )}
            {moreSuppliers && (
              <span className="text-neutral-500">
                Supplier list shows the {suppliers!.length} biggest of{" "}
                {supplierTotal}. Search a product to find the others.
              </span>
            )}
            {listsError && (
              <span className="text-amber-700">
                {listsError}{" "}
                <button type="button" onClick={loadLists} className="underline">
                  Try again
                </button>
              </span>
            )}
          </div>
        )}
      </div>

      <div className="p-5">
        {error && (
          <div
            className="rounded-xl bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 text-sm px-4 py-3 mb-4 flex flex-wrap items-center justify-between gap-2"
            role="alert"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => load(page, filters)}
              className="inline-flex items-center gap-1 underline"
            >
              <ArrowPathIcon className="w-4 h-4" /> Try again
            </button>
          </div>
        )}

        {!loading && !error && !items.length && (
          <div className="text-center py-16">
            <MagnifyingGlassIcon className="w-10 h-10 mx-auto text-neutral-300" />
            <p className="mt-3 font-medium">No products found</p>
            <p className="text-sm text-neutral-500">
              Try a different word, or clear the category or supplier filter.
            </p>
          </div>
        )}

        <div className="grid gap-4 grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {loading
            ? Array.from({ length: 8 }, (_, i) => <SkeletonCard key={i} />)
            : items.map((item) => (
                <ProductCard
                  key={item.id}
                  item={item}
                  onImport={() => setImporting(item)}
                />
              ))}
        </div>

        {pages > 1 && !loading && (
          <div className="flex items-center justify-center gap-3 text-sm mt-6">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => load(page - 1, filters)}
              className="h-10 px-4 rounded-xl border border-neutral-200 dark:border-neutral-700 disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-neutral-500">
              Page {page} of {pages}
            </span>
            <button
              type="button"
              disabled={page >= pages}
              onClick={() => load(page + 1, filters)}
              className="h-10 px-4 rounded-xl border border-neutral-200 dark:border-neutral-700 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </div>

      <ImportDialog
        item={importing}
        categories={storeCatOptions}
        categoryId={lastCategory}
        onCategory={setLastCategory}
        onClose={() => setImporting(null)}
        onDone={(hhcId, productId) => {
          setImporting(null);
          setItems((prev) =>
            prev.map((p) =>
              p.id === hhcId ? { ...p, importedProductId: productId } : p,
            ),
          );
        }}
      />
    </section>
  );
}
