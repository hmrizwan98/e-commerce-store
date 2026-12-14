"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  LinkIcon,
  PhotoIcon,
  TrashIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import FilterCombobox, { storeCategoryOptions, type ComboOption, type StoreCategory } from "../../dropshipping/FilterCombobox";
import { expandCollectionUrlAction, importProductFromUrlAction, previewProductUrlAction, type UrlPreview } from "./actions";
import type { UrlPricing } from "@/lib/url-import/build-product";

const MAX_LINKS = 30;
const field =
  "w-full h-11 px-3 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 focus:outline-none focus:ring-2 focus:ring-primary-500/40 focus:border-primary-500";

type Row = {
  id: string;
  url: string;
  state: "loading" | "ready" | "error" | "importing" | "imported";
  preview?: UrlPreview;
  error?: string;
  selected: boolean;
  productId?: string;
  /** Things to check after import (pictures that stayed on the other site, sold-out options...). */
  notes?: string[];
};

const money = (n: number | undefined, currency?: string) =>
  n === undefined ? "-" : `${!currency || currency === "PKR" ? "Rs." : `${currency} `}${Math.round(n).toLocaleString()}`;
const PLATFORM_LABEL: Record<UrlPreview["platform"], string> = {
  shopify: "Shopify store",
  woocommerce: "WooCommerce store",
  "structured-data": "Product data",
  basic: "Basic page info",
};

/** Lines of the textarea -> clean, unique links (max MAX_LINKS). */
function parseLinks(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[\s,]+/)) {
    const t = raw.trim().replace(/^<|>$/g, "");
    if (!t || !/^(https?:\/\/)?[\w-]+(\.[\w-]+)+/i.test(t)) continue;
    const url = /^https?:\/\//i.test(t) ? t : `https://${t}`;
    if (!out.includes(url)) out.push(url);
  }
  return out;
}

const isCategoryLink = (u: string) => /\/(collections\/[\w-]+|product-category\/[^?#]+)\/?(\?.*)?$/i.test(u) && !/\/products\//i.test(u);

/** Runs `fn` over items, `n` at a time, in order. */
async function pool<T>(items: T[], n: number, fn: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(n, queue.length) }, async () => {
      for (let it = queue.shift(); it !== undefined; it = queue.shift()) await fn(it);
    })
  );
}

export default function UrlImporter({ categories }: { categories: StoreCategory[] }) {
  const categoryOptions = useMemo(() => storeCategoryOptions(categories), [categories]);
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [fetching, setFetching] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  // Bulk settings
  const [markupType, setMarkupType] = useState<"percent" | "fixed">("percent");
  const [markup, setMarkup] = useState("0");
  const [stock, setStock] = useState("10");
  const [categoryId, setCategoryId] = useState("");
  const [status, setStatus] = useState<"draft" | "active">("draft");
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);

  const update = (id: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  async function loadPreview(row: Row) {
    update(row.id, { state: "loading", error: undefined });
    const r = await previewProductUrlAction({ url: row.url }).catch(() => ({ success: false as const, error: "Couldn't reach the server - check your internet." }));
    if (!r.success) return update(row.id, { state: "error", error: r.error, selected: false });
    update(row.id, {
      state: r.preview.importedProductId ? "imported" : "ready",
      preview: r.preview,
      productId: r.preview.importedProductId,
      selected: !r.preview.importedProductId,
    });
  }

  async function fetchAll() {
    const links = parseLinks(text);
    if (!links.length) return toast.error("Paste at least one product link.");
    setFetching(true);
    try {
      const known = new Set(rows.map((r) => r.url));
      const room = Math.max(0, MAX_LINKS - rows.length);
      // A single category link -> its products, already read from the category in one go.
      if (links.length === 1 && isCategoryLink(links[0])) {
        const r = await expandCollectionUrlAction({ url: links[0] });
        if (!r.success) {
          toast.error(r.error, { duration: 7000 });
          return;
        }
        const fresh = r.items.filter((it) => !known.has(it.url));
        if (fresh.length > room) toast(`Up to ${MAX_LINKS} products at a time - the rest were skipped.`, { icon: "ℹ️" });
        const newRows: Row[] = fresh.slice(0, room).map((it, i) => ({
          id: `${Date.now()}-${i}`,
          url: it.url,
          state: it.preview ? (it.preview.importedProductId ? "imported" : "ready") : "loading",
          preview: it.preview,
          productId: it.preview?.importedProductId,
          selected: Boolean(it.preview && !it.preview.importedProductId),
        }));
        setRows((rs) => [...rs, ...newRows]);
        setText("");
        toast.success(`Found ${r.items.length} products in that category`);
        // Anything the category data couldn't describe is read from its own page.
        await pool(newRows.filter((row) => !row.preview), 2, loadPreview);
        return;
      }
      const fresh = links.filter((u) => !known.has(u));
      if (fresh.length > room) toast(`Up to ${MAX_LINKS} links at a time - the rest were skipped.`, { icon: "ℹ️" });
      const newRows: Row[] = fresh.slice(0, room).map((url, i) => ({ id: `${Date.now()}-${i}`, url, state: "loading", selected: false }));
      if (!newRows.length) return;
      setRows((rs) => [...rs, ...newRows]);
      setText("");
      await pool(newRows, 3, loadPreview);
    } finally {
      setFetching(false);
    }
  }

  const ready = rows.filter((r) => r.state === "ready");
  const selected = ready.filter((r) => r.selected);
  const markupNum = Number(markup);
  const stockNum = Number(stock);
  const bulkValid = markup.trim() !== "" && Number.isFinite(markupNum) && markupNum >= 0 && Number.isInteger(stockNum) && stockNum >= 0;

  async function importOne(row: Row, opts: Parameters<typeof importProductFromUrlAction>[0], toastNotes = false): Promise<boolean> {
    update(row.id, { state: "importing", error: undefined });
    const r = await importProductFromUrlAction(opts).catch(() => ({ success: false as const, error: "Couldn't reach the server - check your internet." }));
    if (!r.success) {
      update(row.id, { state: r.error.includes("already in your store") ? "imported" : "ready", error: r.error });
      return false;
    }
    update(row.id, { state: "imported", productId: r.productId, selected: false, error: undefined, notes: r.warnings });
    // Bulk imports show these on each card instead of a pile of pop-ups.
    if (toastNotes) r.warnings.forEach((w) => toast(w, { icon: "⚠️", duration: 8000 }));
    return true;
  }

  async function importSelected() {
    if (!selected.length || !bulkValid) return;
    const list = [...selected];
    setBulkProgress({ done: 0, total: list.length });
    let ok = 0;
    let missingPrice = 0;
    // One at a time: each import copies pictures, so this keeps the server and the store's storage calm.
    for (const row of list) {
      if (row.preview?.price === undefined) {
        missingPrice++;
        update(row.id, { error: "No price on that page - open Review and type your price." });
      } else if (
        await importOne(row, {
          key: row.preview.key,
          pricing: { mode: "markup", type: markupType, value: markupNum },
          stock: stockNum,
          status,
          categoryId: categoryId || undefined,
          includeVariants: true,
        })
      ) {
        ok++;
      }
      setBulkProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
    }
    setBulkProgress(null);
    if (ok) toast.success(`${ok} product${ok === 1 ? "" : "s"} imported${status === "active" ? " and live" : " as draft"}`);
    if (missingPrice) toast.error(`${missingPrice} product${missingPrice === 1 ? " has" : "s have"} no price - use Review to set one.`, { duration: 7000 });
    if (list.length - ok - missingPrice > 0) toast.error(`${list.length - ok - missingPrice} couldn't be imported - see the message on each card.`);
  }

  const openRow = rows.find((r) => r.id === openId && r.preview) ?? null;
  const busy = fetching || bulkProgress !== null;

  return (
    <div className="space-y-5">
      {/* Paste box */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-3">
        <label htmlFor="url-import-links" className="font-semibold flex items-center gap-2">
          <LinkIcon className="w-5 h-5 text-primary-600" /> Product links
        </label>
        <textarea
          id="url-import-links"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void fetchAll();
          }}
          rows={4}
          placeholder={"https://shop.example.com/products/leather-wallet\nhttps://another-shop.pk/product/steel-bottle\n\nOne link per line - or one Shopify/WooCommerce category link to load its products."}
          className="w-full px-3 py-2.5 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 focus:outline-none focus:ring-2 focus:ring-primary-500/40 focus:border-primary-500 placeholder:text-neutral-400"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-neutral-500 max-w-2xl">
            Works best with Shopify and WooCommerce stores; most other shops give the name, picture and price. Big marketplaces
            (Daraz, Amazon, AliExpress) usually block importers. Only import products you&apos;re allowed to sell - pictures and
            text belong to the website that made them.
          </p>
          <button
            type="button"
            onClick={fetchAll}
            disabled={busy || !text.trim()}
            className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-primary-6000 text-white font-medium disabled:opacity-50"
          >
            <ArrowDownTrayIcon className={`w-5 h-5 ${fetching ? "animate-bounce" : ""}`} />
            {fetching ? "Reading pages…" : "Fetch products"}
          </button>
        </div>
      </div>

      {rows.length > 0 && (
        <>
          {/* Bulk settings */}
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">Import several at once</h2>
                <p className="text-xs text-neutral-500">
                  These settings apply to the ticked products. To change one product&apos;s name, price or pictures, use its{" "}
                  <strong>Review</strong> button.
                </p>
              </div>
              <div className="flex gap-2 text-sm">
                <button type="button" className="underline" onClick={() => setRows((rs) => rs.map((r) => (r.state === "ready" ? { ...r, selected: true } : r)))}>
                  Select all
                </button>
                <button type="button" className="underline" onClick={() => setRows((rs) => rs.map((r) => ({ ...r, selected: false })))}>
                  None
                </button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
              <div>
                <p className="font-medium mb-1.5">Price</p>
                <div className="flex gap-2">
                  <div className="inline-flex rounded-xl border border-neutral-200 dark:border-neutral-700 p-1 shrink-0" role="group" aria-label="Markup type">
                    {(["percent", "fixed"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setMarkupType(t)}
                        className={`px-2.5 py-1 rounded-lg ${markupType === t ? "bg-primary-6000 text-white" : "text-neutral-600 dark:text-neutral-300"}`}
                      >
                        {t === "percent" ? "+%" : "+Rs."}
                      </button>
                    ))}
                  </div>
                  <input className={field} type="number" min={0} inputMode="decimal" value={markup} onChange={(e) => setMarkup(e.target.value)} aria-label="Add to the website's price" />
                </div>
                <p className="text-xs text-neutral-500 mt-1">{markupNum > 0 ? `Website's price ${markupType === "percent" ? `+ ${markupNum}%` : `+ Rs.${markupNum}`}` : "Same price as the website"}</p>
              </div>
              <div>
                <p className="font-medium mb-1.5">Stock (each product / option)</p>
                <input className={field} type="number" min={0} step={1} inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} aria-label="Stock" />
              </div>
              <div>
                <p className="font-medium mb-1.5">Category</p>
                <FilterCombobox label="Category" placeholder="No category" options={categoryOptions} value={categoryId} onChange={setCategoryId} emptyText="No categories yet" />
              </div>
              <div>
                <p className="font-medium mb-1.5">Status</p>
                <StatusToggle value={status} onChange={setStatus} />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={importSelected}
                disabled={busy || !selected.length || !bulkValid}
                className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-primary-6000 text-white font-medium disabled:opacity-50"
              >
                {bulkProgress ? `Importing ${bulkProgress.done + 1} of ${bulkProgress.total}…` : `Import ${selected.length || ""} selected`.replace("  ", " ")}
              </button>
              {bulkProgress && (
                <div className="flex-1 min-w-[160px] h-2 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden" aria-hidden="true">
                  <div className="h-full bg-primary-500 transition-all" style={{ width: `${(bulkProgress.done / bulkProgress.total) * 100}%` }} />
                </div>
              )}
              <button
                type="button"
                onClick={() => setRows((rs) => rs.filter((r) => r.state === "loading" || r.state === "importing"))}
                disabled={busy}
                className="text-sm text-neutral-500 underline disabled:opacity-50"
              >
                Clear list
              </button>
            </div>
          </div>

          {/* Results */}
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((row) => (
              <ResultCard
                key={row.id}
                row={row}
                disabled={busy}
                onToggle={() => update(row.id, { selected: !row.selected })}
                onReview={() => setOpenId(row.id)}
                onRetry={() => void loadPreview(row)}
                onRemove={() => setRows((rs) => rs.filter((r) => r.id !== row.id))}
              />
            ))}
          </ul>
        </>
      )}

      <ReviewDialog
        row={openRow}
        categories={categoryOptions}
        defaultCategoryId={categoryId}
        defaultStock={stock}
        onClose={() => setOpenId(null)}
        onImport={async (opts) => {
          if (!openRow) return false;
          const ok = await importOne(openRow, opts, true);
          if (ok) {
            toast.success(opts.status === "active" ? "Imported and live in your store" : "Imported as draft");
            setOpenId(null);
          }
          return ok;
        }}
      />
    </div>
  );
}

function StatusToggle({ value, onChange }: { value: "draft" | "active"; onChange: (v: "draft" | "active") => void }) {
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Status">
      {(
        [
          ["draft", "Draft"],
          ["active", "Publish"],
        ] as const
      ).map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`h-11 rounded-xl border text-sm ${value === v ? "border-primary-500 ring-2 ring-primary-500/30 font-medium" : "border-neutral-200 dark:border-neutral-700"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function ResultCard({
  row,
  disabled,
  onToggle,
  onReview,
  onRetry,
  onRemove,
}: {
  row: Row;
  disabled: boolean;
  onToggle: () => void;
  onReview: () => void;
  onRetry: () => void;
  onRemove: () => void;
}) {
  const p = row.preview;
  let host = row.url;
  try {
    host = new URL(row.url).hostname.replace(/^www\./, "");
  } catch {
    /* keep raw */
  }
  return (
    <li
      className={`relative flex flex-col rounded-2xl border bg-white dark:bg-neutral-900 overflow-hidden ${
        row.selected ? "border-primary-500 ring-2 ring-primary-500/20" : "border-neutral-200 dark:border-neutral-800"
      }`}
    >
      <div className="flex gap-3 p-3">
        <div className="w-24 h-24 shrink-0 rounded-xl overflow-hidden bg-neutral-100 dark:bg-neutral-800 grid place-items-center">
          {row.state === "loading" ? (
            <div className="w-full h-full animate-pulse bg-neutral-200 dark:bg-neutral-700" />
          ) : p?.images[0] ? (
            // eslint-disable-next-line @next/next/no-img-element -- other website's picture, admin-only preview
            <img src={p.images[0]} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
          ) : (
            <PhotoIcon className="w-8 h-8 text-neutral-400" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          {row.state === "loading" ? (
            <>
              <div className="h-4 w-3/4 rounded bg-neutral-200 dark:bg-neutral-700 animate-pulse" />
              <div className="h-3 w-1/2 rounded bg-neutral-100 dark:bg-neutral-800 animate-pulse mt-2" />
              <p className="text-xs text-neutral-500 mt-3 truncate">Reading {host}…</p>
            </>
          ) : p ? (
            <>
              <p className="font-medium leading-snug line-clamp-2 break-words">{p.name}</p>
              <p className="text-xs text-neutral-500 mt-1 truncate">
                {host} · {PLATFORM_LABEL[p.platform]}
              </p>
              <p className="text-sm mt-1.5">
                {p.price === undefined ? <span className="text-amber-700 text-xs font-medium">No price found - set it in Review</span> : <strong>{money(p.price, p.currency)}</strong>}
                {p.compareAtPrice ? <span className="ml-1.5 text-xs text-neutral-400 line-through">{money(p.compareAtPrice, p.currency)}</span> : null}
                {p.variants.length > 0 && <span className="ml-1.5 text-xs text-neutral-500">· {p.variants.length} options</span>}
                {p.images.length > 1 && <span className="ml-1.5 text-xs text-neutral-500">· {p.images.length} pictures</span>}
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-medium break-all line-clamp-2">{host}</p>
              <p className="text-xs text-red-600 mt-1.5 flex gap-1">
                <ExclamationTriangleIcon className="w-4 h-4 shrink-0" />
                <span>{row.error}</span>
              </p>
            </>
          )}
        </div>
        {row.state === "ready" && (
          <input
            type="checkbox"
            checked={row.selected}
            onChange={onToggle}
            disabled={disabled}
            aria-label={`Select ${p?.name ?? host}`}
            className="mt-1 w-5 h-5 rounded border-neutral-300 text-primary-600 focus:ring-primary-500 shrink-0"
          />
        )}
      </div>

      {row.state === "imported" && row.notes && row.notes.length > 0 && (
        <ul className="mx-3 mb-2 space-y-1 text-xs text-amber-800 dark:text-amber-300 rounded-lg bg-amber-50 dark:bg-amber-900/20 px-2.5 py-1.5">
          {row.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      {p && row.error && row.state !== "error" && (
        <p className="mx-3 mb-2 text-xs text-red-600 rounded-lg bg-red-50 dark:bg-red-900/20 px-2.5 py-1.5" role="alert">
          {row.error}
        </p>
      )}

      <div className="mt-auto flex items-center gap-2 border-t border-neutral-100 dark:border-neutral-800 px-3 py-2 text-sm">
        {row.state === "imported" && row.productId ? (
          <>
            <span className="inline-flex items-center gap-1 text-green-700">
              <CheckCircleIcon className="w-4 h-4" /> In your store
            </span>
            <Link prefetch={false} href={`/admin/products/${row.productId}/edit` as never} className="ml-auto underline">
              Edit product
            </Link>
          </>
        ) : row.state === "importing" ? (
          <span className="inline-flex items-center gap-1.5 text-neutral-500">
            <ArrowPathIcon className="w-4 h-4 animate-spin" /> Importing… (copying pictures)
          </span>
        ) : row.state === "error" ? (
          <>
            <button type="button" onClick={onRetry} disabled={disabled} className="inline-flex items-center gap-1 underline disabled:opacity-50">
              <ArrowPathIcon className="w-4 h-4" /> Try again
            </button>
            <a href={row.url} target="_blank" rel="noopener noreferrer nofollow" className="text-neutral-500 underline">
              Open page
            </a>
          </>
        ) : row.state === "ready" ? (
          <>
            <button type="button" onClick={onReview} disabled={disabled} className="px-3 py-1.5 rounded-lg bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300 font-medium disabled:opacity-50">
              Review &amp; import
            </button>
            <a href={row.url} target="_blank" rel="noopener noreferrer nofollow" className="text-neutral-500 underline">
              Source
            </a>
          </>
        ) : null}
        {row.state !== "loading" && row.state !== "importing" && (
          <button type="button" onClick={onRemove} disabled={disabled} aria-label="Remove from list" className="ml-auto p-1 rounded-md text-neutral-400 hover:text-red-600 disabled:opacity-50">
            <TrashIcon className="w-4 h-4" />
          </button>
        )}
      </div>
    </li>
  );
}

function ReviewDialog({
  row,
  categories,
  defaultCategoryId,
  defaultStock,
  onClose,
  onImport,
}: {
  row: Row | null;
  categories: ComboOption[];
  defaultCategoryId: string;
  defaultStock: string;
  onClose: () => void;
  onImport: (opts: Parameters<typeof importProductFromUrlAction>[0]) => Promise<boolean>;
}) {
  const p = row?.preview;
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [compareAt, setCompareAt] = useState("");
  const [stock, setStock] = useState("10");
  const [categoryId, setCategoryId] = useState("");
  const [status, setStatus] = useState<"draft" | "active">("draft");
  const [includeVariants, setIncludeVariants] = useState(true);
  const [picked, setPicked] = useState<number[]>([]);
  const [showDesc, setShowDesc] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  closeRef.current = onClose;
  busyRef.current = busy;
  const openKey = row?.id;

  // Fresh form each time a product is opened.
  useEffect(() => {
    if (!openKey || !p) return;
    setName(p.name);
    setPrice(p.price !== undefined ? String(Math.round(p.price)) : "");
    setCompareAt(p.compareAtPrice !== undefined ? String(Math.round(p.compareAtPrice)) : "");
    setStock(defaultStock);
    setCategoryId(defaultCategoryId);
    setStatus("draft");
    setIncludeVariants(true);
    setPicked(p.images.map((_, i) => i).slice(0, 10));
    setShowDesc(false);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when another product opens
  }, [openKey]);

  // Inline window (keeps the admin theme): Escape closes, focus moves in, page behind doesn't scroll.
  useEffect(() => {
    if (!openKey) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !busyRef.current) closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [openKey]);

  if (!row || !p) return null;

  const priceNum = Number(price);
  const compareNum = compareAt.trim() ? Number(compareAt) : undefined;
  const stockNum = Number(stock);
  const valid = price.trim() !== "" && Number.isFinite(priceNum) && priceNum > 0 && Number.isInteger(stockNum) && stockNum >= 0 && (compareNum === undefined || (Number.isFinite(compareNum) && compareNum >= 0));
  const priceGap = p.variants.some((v) => v.price !== undefined && p.price !== undefined && Math.round(v.price) !== Math.round(p.price));
  const optionNames = p.options.map((o) => o.name).join(", ");

  function togglePic(i: number) {
    setPicked((list) => (list.includes(i) ? list.filter((x) => x !== i) : list.length >= 10 ? list : [...list, i]));
  }

  async function run() {
    if (!p) return;
    setBusy(true);
    setError(null);
    const pricing: UrlPricing = { mode: "set", price: priceNum, ...(compareNum ? { compareAtPrice: compareNum } : {}) };
    try {
      const ok = await onImport({
        key: p.key,
        name,
        pricing,
        stock: stockNum,
        status,
        categoryId: categoryId || undefined,
        includeVariants,
        imageIndexes: picked,
      });
      if (!ok) setError("Import didn't finish - see the message on the product card.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100]">
      <div className="absolute inset-0 bg-neutral-950/50 backdrop-blur-[2px]" aria-hidden="true" onClick={() => !busy && onClose()} />
      <div className="absolute inset-0 overflow-y-auto pointer-events-none">
        <div className="flex min-h-full items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="url-import-title"
            tabIndex={-1}
            className="pointer-events-auto w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl bg-white dark:bg-neutral-900 shadow-2xl outline-none"
          >
            <div className="flex items-start gap-3 p-5 border-b border-neutral-100 dark:border-neutral-800">
              <div className="min-w-0 flex-1">
                <h3 id="url-import-title" className="font-semibold">
                  Review before importing
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5 truncate">
                  From {p.sourceHost} · {PLATFORM_LABEL[p.platform]}
                </p>
              </div>
              <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700">
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 text-sm">
              {/* Pictures */}
              <div>
                <p className="font-medium mb-2">
                  Pictures <span className="font-normal text-neutral-500">({picked.length} chosen - the first is the main picture; tap to add or remove)</span>
                </p>
                {p.images.length ? (
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                    {p.images.map((src, i) => {
                      const pos = picked.indexOf(i);
                      return (
                        <button
                          key={src}
                          type="button"
                          onClick={() => togglePic(i)}
                          aria-pressed={pos >= 0}
                          aria-label={`Picture ${i + 1}${pos >= 0 ? `, chosen as number ${pos + 1}` : ""}`}
                          className={`relative aspect-square rounded-xl overflow-hidden border-2 ${pos >= 0 ? "border-primary-500" : "border-transparent opacity-50"}`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element -- other website's picture, admin-only preview */}
                          <img src={src} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover bg-neutral-100 dark:bg-neutral-800" />
                          {pos >= 0 && (
                            <span className="absolute top-1 left-1 min-w-[20px] h-5 px-1 rounded-full bg-primary-6000 text-white text-[11px] grid place-items-center">{pos === 0 ? "Main" : pos + 1}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-amber-700 text-xs">No pictures were found - add them after importing.</p>
                )}
                <p className="text-xs text-neutral-500 mt-1.5">Pictures are copied into your store, so they keep working even if the other website changes.</p>
              </div>

              <div>
                <label className="font-medium mb-1.5 block" htmlFor="url-import-name">
                  Product name
                </label>
                <input id="url-import-name" className={field} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="font-medium mb-1.5 block" htmlFor="url-import-price">
                    Your price (Rs.)
                  </label>
                  <input id="url-import-price" className={field} type="number" min={1} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
                  <p className="text-xs text-neutral-500 mt-1">{p.price !== undefined ? `Website: ${money(p.price, p.currency)}` : "No price on the page - type yours"}</p>
                </div>
                <div>
                  <label className="font-medium mb-1.5 block" htmlFor="url-import-compare">
                    Was price <span className="font-normal text-neutral-500">(optional)</span>
                  </label>
                  <input id="url-import-compare" className={field} type="number" min={0} inputMode="decimal" value={compareAt} onChange={(e) => setCompareAt(e.target.value)} placeholder="Shown crossed out" />
                </div>
                <div>
                  <label className="font-medium mb-1.5 block" htmlFor="url-import-stock">
                    Stock{p.variants.length && includeVariants ? " (each option)" : ""}
                  </label>
                  <input id="url-import-stock" className={field} type="number" min={0} step={1} inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} />
                </div>
              </div>
              {p.currency && p.currency !== "PKR" && (
                <p className="text-amber-700 text-xs -mt-3">This website shows prices in {p.currency}. Type your price in rupees.</p>
              )}

              {p.variants.length > 0 && (
                <label className="flex gap-3 items-start rounded-xl border border-neutral-200 dark:border-neutral-700 p-3 cursor-pointer">
                  <input type="checkbox" checked={includeVariants} onChange={(e) => setIncludeVariants(e.target.checked)} className="mt-0.5 w-5 h-5 rounded border-neutral-300 text-primary-600 focus:ring-primary-500" />
                  <span>
                    <span className="font-medium block">
                      Add the {p.variants.length} options ({optionNames})
                    </span>
                    <span className="text-xs text-neutral-500">
                      {priceGap
                        ? "Options with a different price on the website keep the same difference from your price."
                        : "Every option gets your price."}{" "}
                      Sold-out options are added with 0 stock.
                    </span>
                  </span>
                </label>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="font-medium mb-1.5">Category</p>
                  <FilterCombobox label="Category" placeholder="No category (choose later)" options={categories} value={categoryId} onChange={setCategoryId} emptyText="No categories - create them in Catalog → Categories" />
                </div>
                <div>
                  <p className="font-medium mb-1.5">Status</p>
                  <StatusToggle value={status} onChange={setStatus} />
                </div>
              </div>

              {p.descriptionHtml && (
                <div>
                  <button type="button" onClick={() => setShowDesc((s) => !s)} className="font-medium underline">
                    {showDesc ? "Hide description" : "Show description"}
                  </button>
                  {showDesc && (
                    <div
                      className="mt-2 max-h-60 overflow-y-auto rounded-xl border border-neutral-200 dark:border-neutral-700 p-3 prose prose-sm dark:prose-invert max-w-none min-w-0 break-words [overflow-wrap:anywhere]"
                      // Sanitised on the server (allow-listed tags, no attributes).
                      dangerouslySetInnerHTML={{ __html: p.descriptionHtml }}
                    />
                  )}
                  <p className="text-xs text-neutral-500 mt-1">You can edit the description after importing.</p>
                </div>
              )}

              {error && (
                <p className="text-red-600 text-sm rounded-lg bg-red-50 dark:bg-red-900/20 px-3 py-2" role="alert">
                  {row.error ?? error}
                </p>
              )}
            </div>

            <div className="flex gap-2 p-5 pt-0">
              <button type="button" onClick={onClose} disabled={busy} className="px-5 h-11 rounded-xl border border-neutral-200 dark:border-neutral-700">
                Cancel
              </button>
              <button type="button" disabled={busy || !valid || !name.trim()} onClick={run} className="flex-1 h-11 rounded-xl bg-primary-6000 text-white font-medium disabled:opacity-50">
                {busy ? "Importing… (copying pictures)" : status === "active" ? "Import & publish" : "Import as draft"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
