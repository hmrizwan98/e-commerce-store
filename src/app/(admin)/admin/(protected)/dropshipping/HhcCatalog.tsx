"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { lowPriceWarning, sellingPrice, type HhcCategory, type HhcSupplier, type MarkupType } from "@/lib/integrations/hhc/hhc-data";
import { getHhcCategoriesAction, getHhcSuppliersAction, importHhcProductAction, searchHhcProductsAction, type HhcCatalogItem } from "./actions";

const card = "bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl";
const input = "px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent";
const rs = (n: number) => `Rs.${Math.round(n).toLocaleString()}`;

type StoreCategory = { id: string; name: string; parentId: string | null };

/** Parent categories first, each followed by its sub-categories ("Men › Shirts"). */
function categoryOptions(categories: StoreCategory[]) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return categories
    .map((c) => ({ id: c.id, label: c.parentId && byId.get(c.parentId) ? `${byId.get(c.parentId)!.name} › ${c.name}` : c.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

function ImportPanel({
  item,
  categories,
  categoryId,
  onCategory,
  onDone,
  onCancel,
}: {
  item: HhcCatalogItem;
  categories: { id: string; label: string }[];
  categoryId: string;
  onCategory: (id: string) => void;
  onDone: (productId: string) => void;
  onCancel: () => void;
}) {
  const [type, setType] = useState<MarkupType>("percent");
  const [value, setValue] = useState("40");
  const [status, setStatus] = useState<"draft" | "active">("draft");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const markup = Number(value);
  const valid = value.trim() !== "" && Number.isFinite(markup) && markup >= 0;
  const price = valid ? sellingPrice(item.wholesalePrice, { type, value: markup }) : null;
  const warning = price !== null ? lowPriceWarning(price, item.wholesalePrice) : null;

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const r = await importHhcProductAction({ hhcProductId: item.id, pricing: { type, value: markup }, status, categoryId: categoryId || undefined });
      if (!r.success) return setError(r.error);
      r.warnings.forEach((w) => toast(w, { icon: "⚠️", duration: 7000 }));
      toast.success(status === "active" ? "Imported and live in your store" : "Imported as draft");
      onDone(r.productId);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 p-3 border-t border-neutral-200 dark:border-neutral-800 text-sm">
      <div className="flex gap-2">
        <select className={input} value={type} onChange={(e) => setType(e.target.value as MarkupType)} aria-label="Markup type">
          <option value="percent">Markup %</option>
          <option value="fixed">Markup Rs.</option>
        </select>
        <input className={`${input} w-24`} type="number" min={0} value={value} onChange={(e) => setValue(e.target.value)} aria-label="Markup value" />
      </div>
      <p>
        Your price: <strong>{price !== null ? rs(price) : "-"}</strong>
        {item.type === "variable" && <span className="text-neutral-500"> (each size/colour priced from its own HHC cost)</span>}
      </p>
      {warning && <p className="text-amber-700 text-xs">{warning}</p>}
      <select className={`${input} w-full`} value={categoryId} onChange={(e) => onCategory(e.target.value)} aria-label="Category">
        <option value="">No category (choose later)</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
      {!categoryId && <p className="text-xs text-neutral-500">Without a category the product still shows in your shop and search, but not on category pages or menus.</p>}
      <select className={`${input} w-full`} value={status} onChange={(e) => setStatus(e.target.value as "draft" | "active")} aria-label="Status">
        <option value="draft">Save as draft (review first)</option>
        <option value="active">Publish now</option>
      </select>
      {error && <p className="text-red-600 text-xs" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy || !valid} onClick={run} className="flex-1 px-4 py-2 rounded-full bg-primary-6000 text-white font-medium disabled:opacity-50">
          {busy ? "Importing…" : "Import"}
        </button>
        <button type="button" onClick={onCancel} className="px-4 py-2 rounded-full border border-neutral-300 dark:border-neutral-700">
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function HhcCatalog({ categories: storeCategories }: { categories: StoreCategory[] }) {
  const catOptions = useMemo(() => categoryOptions(storeCategories), [storeCategories]);
  // Remembered between imports so a batch of similar products goes to the same category.
  const [lastCategory, setLastCategory] = useState("");
  const [categories, setCategories] = useState<HhcCategory[]>([]);
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState<number | undefined>();
  const [suppliers, setSuppliers] = useState<HhcSupplier[]>([]);
  const [supplierTotal, setSupplierTotal] = useState(0);
  const [supplierId, setSupplierId] = useState<number | undefined>();
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<HhcCatalogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [perPage, setPerPage] = useState(24);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState<number | null>(null);

  async function load(p: number, s = search, c = categoryId, sup = supplierId) {
    setLoading(true);
    setError(null);
    try {
      const r = await searchHhcProductsAction({ search: s, categoryId: c, supplierId: sup, page: p });
      if (!r.success) return setError(r.error);
      setItems(r.items);
      setTotal(r.total);
      setPerPage(r.perPage || 24);
      setPage(r.page);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    getHhcCategoriesAction().then((r) => r.success && setCategories(r.categories));
    getHhcSuppliersAction().then((r) => {
      if (!r.success) return;
      setSuppliers([...r.suppliers].sort((a, b) => (b.productCount ?? 0) - (a.productCount ?? 0)));
      setSupplierTotal(r.total);
    });
    void load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pages = Math.max(1, Math.ceil(total / (perPage || 24)));

  return (
    <div className="space-y-4">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load(1);
        }}
      >
        <div className="relative flex-1 min-w-[200px]">
          <MagnifyingGlassIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input className={`${input} w-full pl-9`} placeholder="Search HHC products" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select
          className={input}
          value={categoryId ?? ""}
          onChange={(e) => {
            const c = e.target.value ? Number(e.target.value) : undefined;
            setCategoryId(c);
            void load(1, search, c);
          }}
          aria-label="HHC category"
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <optgroup key={c.id} label={c.name}>
              <option value={c.id}>{c.name} (all)</option>
              {c.children.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <select
          className={`${input} max-w-[260px]`}
          value={supplierId ?? ""}
          onChange={(e) => {
            const sup = e.target.value ? Number(e.target.value) : undefined;
            setSupplierId(sup);
            void load(1, search, categoryId, sup);
          }}
          aria-label="Supplier"
        >
          <option value="">All suppliers</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.city ? ` - ${s.city}` : ""}
              {s.productCount !== undefined ? ` (${s.productCount})` : ""}
              {s.deliveryRate !== undefined ? ` · ${s.deliveryRate}% delivered` : ""}
            </option>
          ))}
        </select>
        <button type="submit" className="px-5 py-2 rounded-full bg-primary-6000 text-white text-sm font-medium">
          Search
        </button>
      </form>

      {supplierTotal > suppliers.length && (
        <p className="text-xs text-neutral-500">Showing the {suppliers.length} biggest of {supplierTotal} suppliers - search a product name to find others.</p>
      )}
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      {loading && <p className="text-sm text-neutral-500">Loading HHC products…</p>}
      {!loading && !error && !items.length && <p className="text-sm text-neutral-500">No products found.</p>}

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {items.map((item) => (
          <div key={item.id} className={`${card} overflow-hidden flex flex-col`}>
            <div className="aspect-square bg-neutral-100 dark:bg-neutral-800">
              {item.thumbnail && (
                // eslint-disable-next-line @next/next/no-img-element -- supplier CDN image, admin-only preview
                <img src={item.thumbnail} alt={item.name} loading="lazy" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              )}
            </div>
            <div className="p-3 space-y-1 text-sm flex-1">
              <p className="font-medium line-clamp-2">{item.name}</p>
              <p>
                Cost <strong>{rs(item.wholesalePrice)}</strong>
                {item.suggestedPrice ? <span className="text-neutral-500"> · suggested {rs(item.suggestedPrice)}</span> : null}
              </p>
              <p className="text-neutral-500 text-xs">
                {item.stockStatus || (item.quantity > 0 ? "In stock" : "Out of stock")} ({item.quantity})
                {item.supplierName ? ` · ${item.supplierName}` : ""}
                {item.supplierCity ? ` · ${item.supplierCity}` : ""}
                {item.type === "variable" ? ` · ${item.variationCount} options` : ""}
                {item.pdr !== undefined ? ` · PDR ${item.pdr}%` : ""}
              </p>
            </div>
            {item.importedProductId ? (
              <Link href={`/admin/products/${item.importedProductId}/edit` as never} className="m-3 mt-0 text-center px-4 py-2 rounded-full border border-green-600 text-green-700 text-sm">
                Imported - edit product
              </Link>
            ) : importing === item.id ? (
              <ImportPanel
                item={item}
                categories={catOptions}
                categoryId={lastCategory}
                onCategory={setLastCategory}
                onCancel={() => setImporting(null)}
                onDone={(productId) => {
                  setImporting(null);
                  setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, importedProductId: productId } : p)));
                }}
              />
            ) : (
              <button type="button" onClick={() => setImporting(item.id)} className="m-3 mt-0 px-4 py-2 rounded-full bg-primary-6000 text-white text-sm font-medium">
                Import to my store
              </button>
            )}
          </div>
        ))}
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <button type="button" disabled={page <= 1 || loading} onClick={() => load(page - 1)} className="px-4 py-2 rounded-full border disabled:opacity-40">
            Previous
          </button>
          <span>
            Page {page} of {pages}
          </span>
          <button type="button" disabled={page >= pages || loading} onClick={() => load(page + 1)} className="px-4 py-2 rounded-full border disabled:opacity-40">
            Next
          </button>
        </div>
      )}
    </div>
  );
}
