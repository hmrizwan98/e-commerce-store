"use client";

import { useStoreMode } from "@/lib/store-mode/StoreModeContext";
import { useFormatMoney } from "@/lib/currency/CurrencyContext";
import React, { useState, useEffect, useMemo } from "react";
import Checkbox from "@/shared/Checkbox/Checkbox";
import Slider from "rc-slider";
import "rc-slider/assets/index.css";
import Radio from "@/shared/Radio/Radio";
import MySwitch from "@/components/MySwitch";
import { SORT_OPTIONS } from "@/lib/filters/constants";
import { facetLabel } from "@/lib/filters/facets";
import { colorSwatch, isHexColor, nameForHex } from "@/lib/products/color-swatch";
import { useFilterParams } from "@/hooks/useFilterParams";
import type { FilterCategoryOption } from "@/components/TabFilters";
import { AdjustmentsHorizontalIcon, ArrowPathIcon, ChevronDownIcon } from "@heroicons/react/24/outline";

export interface SidebarFiltersProps {
  categories?: FilterCategoryOption[];
  availableColors?: string[];
  availableSizes?: string[];
  /** [min, max] of the store's product prices (getFilterFacets); none -> no price filter. */
  priceRange?: [number, number] | null;
  showHeader?: boolean;
  /** Theme Collection setting "Show sorting". */
  showSorting?: boolean;
}

/** How many options a long list shows before "+ N more" (market standard: 5-8). */
const VISIBLE_OPTIONS = 6;

/**
 * One collapsible filter group (Categories, Colors...). The heading is a button: click to
 * open / close; the number of chosen options stays visible on it while it's closed.
 */
function FilterSection({
  id,
  title,
  count = 0,
  defaultOpen = true,
  children,
}: {
  id: string;
  title: string;
  count?: number;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  // A group with something chosen in it always starts open.
  const [open, setOpen] = useState(defaultOpen || count > 0);
  return (
    <div className="relative flex flex-col py-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`filter-section-${id}`}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center justify-between gap-2 py-1 text-left group"
      >
        <span className="flex items-center gap-2">
          <span className="font-bold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white">
            {title}
          </span>
          {count > 0 && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-900 text-white dark:bg-white dark:text-slate-900">
              {count}
            </span>
          )}
        </span>
        <ChevronDownIcon
          className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>
      <div id={`filter-section-${id}`} hidden={!open} className="pt-2.5">
        {children}
      </div>
    </div>
  );
}

/** First VISIBLE_OPTIONS items + a "+ N more" / "Show less" toggle. Opens itself when a hidden item is chosen. */
function useShowMore<T>(items: T[], isChosen: (item: T) => boolean) {
  const hiddenChosen = items.slice(VISIBLE_OPTIONS).some(isChosen);
  const [expanded, setExpanded] = useState(hiddenChosen);
  useEffect(() => {
    if (hiddenChosen) setExpanded(true);
  }, [hiddenChosen]);
  const extra = Math.max(0, items.length - VISIBLE_OPTIONS);
  const visible = expanded || extra === 0 ? items : items.slice(0, VISIBLE_OPTIONS);
  const toggle =
    extra > 0 ? (
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
        className="mt-1 ml-2 text-xs font-bold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white underline-offset-4 hover:underline"
      >
        {expanded ? "Show less" : `+ ${extra} more`}
      </button>
    ) : null;
  return { visible, toggle };
}

// Every filter change commits straight to the URL
const SidebarFilters = ({
  categories = [],
  // The store's own values only (getFilterFacets) - no demo colours/sizes/categories.
  availableColors = [],
  availableSizes = [],
  priceRange: priceRangeProp = null,
  showHeader = true,
  showSorting = true,
}: SidebarFiltersProps) => {
  // Catalogue website with prices hidden: no price filter (it would reveal the prices).
  const { showPrices, mode } = useStoreMode();
  const isCatalogue = mode === "catalogue";
  const priceRange = showPrices ? priceRangeProp : null;
  const formatMoney = useFormatMoney();
  const { filters, applyFilters, clearAll } = useFilterParams();

  // Dynamic Categories from props (or fallbacks)
  const priceMin = priceRange?.[0] ?? 0;
  const priceMax = priceRange?.[1] ?? 0;
  const PRICE_RANGE = useMemo<[number, number]>(() => [priceMin, priceMax], [priceMin, priceMax]);
  const hasPrice = Boolean(priceRange && priceRange[1] > priceRange[0]);
  const DATA_categories = categories.map((c) => ({ name: c.name }));

  // Deduplicate and canonicalize colors so hex codes (like #000000) and lowercase variants merge cleanly
  const DATA_colors = useMemo(() => {
    const map = new Map<string, { name: string; label: string; hex: string | null }>();
    for (const raw of availableColors) {
      const s = colorSwatch(raw);
      const canonicalName = isHexColor(raw) ? nameForHex(raw) : s.name || raw;
      const label = facetLabel(canonicalName);
      const key = label.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { name: raw, label, hex: s.hex });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [availableColors]);

  const DATA_sizes = availableSizes.map((name) => ({ name, label: facetLabel(name) }));
  const DATA_sortOrderRadios = SORT_OPTIONS;

  const [isOnSale, setIsIsOnSale] = useState(filters.sale);
  const [rangePrices, setRangePrices] = useState<number[]>([
    filters.minPrice ?? PRICE_RANGE[0],
    filters.maxPrice ?? PRICE_RANGE[1],
  ]);
  const [categoriesState, setCategoriesState] = useState<string[]>(filters.category);
  const [colorsState, setColorsState] = useState<string[]>(filters.color);
  const [sizesState, setSizesState] = useState<string[]>(filters.size);
  const [sortOrderStates, setSortOrderStates] = useState<string>(filters.sort ?? "");

  // Sync state when filters URL prop changes or resets
  useEffect(() => {
    setCategoriesState(filters.category);
    setColorsState(filters.color);
    setSizesState(filters.size);
    setIsIsOnSale(filters.sale);
    setSortOrderStates(filters.sort ?? "");
    setRangePrices([
      filters.minPrice ?? PRICE_RANGE[0],
      filters.maxPrice ?? PRICE_RANGE[1],
    ]);
  }, [filters, PRICE_RANGE]);

  const activeCount =
    categoriesState.length +
    colorsState.length +
    sizesState.length +
    (isOnSale ? 1 : 0) +
    (sortOrderStates ? 1 : 0) +
    (filters.minPrice !== undefined || filters.maxPrice !== undefined ? 1 : 0);

  const hasActiveFilters = activeCount > 0;

  const handleClearAll = () => {
    setCategoriesState([]);
    setColorsState([]);
    setSizesState([]);
    setIsIsOnSale(false);
    setSortOrderStates("");
    setRangePrices([PRICE_RANGE[0], PRICE_RANGE[1]]);
    clearAll();
  };

  const handleChangeCategories = (checked: boolean, name: string) => {
    const next = checked
      ? [...categoriesState, name]
      : categoriesState.filter((i) => i !== name);
    setCategoriesState(next);
    applyFilters({ category: next });
  };

  const isColorSelected = (item: { name: string; label: string }) => {
    const key = item.name.toLowerCase();
    const labelKey = item.label.toLowerCase();
    return colorsState.some((c) => {
      const lower = c.toLowerCase();
      return lower === key || lower === labelKey;
    });
  };

  const handleChangeColors = (checked: boolean, item: { name: string; label: string }) => {
    const key = item.name.toLowerCase();
    const labelKey = item.label.toLowerCase();
    const next = checked
      ? [...colorsState.filter((c) => c.toLowerCase() !== key && c.toLowerCase() !== labelKey), item.name]
      : colorsState.filter((c) => c.toLowerCase() !== key && c.toLowerCase() !== labelKey);
    setColorsState(next);
    applyFilters({ color: next });
  };

  const handleChangeSizes = (checked: boolean, name: string) => {
    const next = checked ? [...sizesState, name] : sizesState.filter((i) => i !== name);
    setSizesState(next);
    applyFilters({ size: next });
  };

  const handleChangeSortOrder = (id: string) => {
    setSortOrderStates(id);
    applyFilters({ sort: id || undefined });
  };

  const handleChangeOnSale = (enabled: boolean) => {
    setIsIsOnSale(enabled);
    applyFilters({ sale: enabled });
  };

  const handleChangePriceRange = (range: number[]) => {
    setRangePrices(range);
  };

  const commitPriceRange = () => {
    applyFilters({
      minPrice: rangePrices[0] === PRICE_RANGE[0] ? undefined : rangePrices[0],
      maxPrice: rangePrices[1] === PRICE_RANGE[1] ? undefined : rangePrices[1],
    });
  };

  const categoryList = useShowMore(DATA_categories, (c) => categoriesState.includes(c.name));
  const renderTabsCategories = () => {
    return (
      <FilterSection id="categories" title="Categories" count={categoriesState.length}>
        <div className="space-y-0.5">
          {categoryList.visible.map((item) => (
            <div
              key={item.name}
              className="flex items-center justify-between py-1 px-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
            >
              <Checkbox
                id={`cat-filter-${item.name.toLowerCase().replace(/[^a-z0-9]/g, "-")}`}
                name={item.name}
                label={(item as { label?: string }).label ?? item.name}
                checked={categoriesState.includes(item.name)}
                sizeClassName="w-4 h-4 rounded"
                labelClassName="text-xs font-medium text-slate-700 dark:text-slate-300 group-hover:text-slate-900"
                onChange={(checked) => handleChangeCategories(checked, item.name)}
              />
            </div>
          ))}
          {categoryList.toggle}
        </div>
      </FilterSection>
    );
  };

  const colorList = useShowMore(DATA_colors, isColorSelected);
  const renderTabsColor = () => {
    return (
      <FilterSection id="colors" title="Colors" count={colorsState.length}>
        <div className="space-y-0.5">
          {colorList.visible.map((item) => {
            const checked = isColorSelected(item);
            return (
              <label
                key={item.label}
                htmlFor={`color-filter-${item.label.toLowerCase().replace(/[^a-z0-9]/g, "-")}`}
                className="flex items-center py-1.5 px-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors group"
              >
                {/* Checkbox first, like Categories: [box] (swatch) Name */}
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    id={`color-filter-${item.label.toLowerCase().replace(/[^a-z0-9]/g, "-")}`}
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => handleChangeColors(e.target.checked, item)}
                    className="rounded border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-primary-600 focus:ring-2 focus:ring-primary-500/20 w-4 h-4 cursor-pointer transition-all shrink-0"
                  />
                  <span
                    className="w-4 h-4 rounded-full border border-black/10 dark:border-white/20 shadow-2xs shrink-0"
                    style={{ backgroundColor: item.hex || "#e2e8f0" }}
                    title={item.label}
                  />
                  <span
                    className={`text-xs truncate ${
                      checked
                        ? "font-bold text-slate-900 dark:text-white"
                        : "font-medium text-slate-700 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-white"
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
              </label>
            );
          })}
          {colorList.toggle}
        </div>
      </FilterSection>
    );
  };

  const renderTabsSize = () => {
    return (
      <FilterSection id="sizes" title="Sizes" count={sizesState.length}>
        <div className="flex flex-wrap gap-1.5">
          {DATA_sizes.map((item) => {
            const isSelected = sizesState.includes(item.name);
            return (
              <button
                key={item.name}
                type="button"
                onClick={() => handleChangeSizes(!isSelected, item.name)}
                className={`px-3 py-1.5 text-xs font-bold rounded-xl border transition-all cursor-pointer ${
                  isSelected
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-slate-900 dark:border-white shadow-xs"
                    : "bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 hover:border-slate-400"
                }`}
              >
                {(item as { label?: string }).label ?? item.name}
              </button>
            );
          })}
        </div>
      </FilterSection>
    );
  };

  const renderTabsPriceRange = () => {
    return (
      <FilterSection
        id="price"
        title="Price Range"
        count={filters.minPrice !== undefined || filters.maxPrice !== undefined ? 1 : 0}
      >
        <div className="space-y-3.5">
        <div className="px-1.5 pt-1">
          <Slider
            range
            min={PRICE_RANGE[0]}
            max={PRICE_RANGE[1]}
            step={5}
            defaultValue={[rangePrices[0], rangePrices[1]]}
            allowCross={false}
            onChange={(_input: number | number[]) =>
              handleChangePriceRange(_input as number[])
            }
            onAfterChange={commitPriceRange}
          />
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <div className="rounded-xl border border-slate-200/70 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/60 p-2 text-center">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Min Price
            </span>
            <span className="block text-xs font-bold text-slate-900 dark:text-slate-100 mt-0.5">
              {formatMoney(rangePrices[0])}
            </span>
          </div>
          <div className="rounded-xl border border-slate-200/70 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/60 p-2 text-center">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Max Price
            </span>
            <span className="block text-xs font-bold text-slate-900 dark:text-slate-100 mt-0.5">
              {formatMoney(rangePrices[1])}
            </span>
          </div>
        </div>
        </div>
      </FilterSection>
    );
  };

  const renderTabsSortOrder = () => {
    return (
      <FilterSection id="sort" title="Sort Order" count={sortOrderStates ? 1 : 0} defaultOpen={false}>
        <div className="space-y-1">
          {DATA_sortOrderRadios.map((item) => (
            <div
              key={item.id}
              className="py-1 px-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
            >
              <Radio
                id={item.id}
                name="radioNameSort"
                label={item.name}
                defaultChecked={sortOrderStates === item.id}
                sizeClassName="w-4 h-4"
                onChange={handleChangeSortOrder}
                className="!text-xs font-medium text-slate-700 dark:text-slate-300"
              />
            </div>
          ))}
        </div>
      </FilterSection>
    );
  };

  return (
    <div className="text-slate-900 dark:text-slate-100">
      {showHeader && (
        <div className="flex items-center justify-between pb-3.5 mb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 flex items-center justify-center shadow-2xs">
              <AdjustmentsHorizontalIcon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                Filters
              </h3>
            </div>
            {hasActiveFilters && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-900 text-white dark:bg-white dark:text-slate-900 ml-1">
                {activeCount}
              </span>
            )}
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearAll}
              className="inline-flex items-center gap-1 text-xs font-bold text-rose-500 hover:text-rose-600 dark:text-rose-400 transition-colors cursor-pointer"
            >
              <ArrowPathIcon className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      )}
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {/* Order chosen by the store owner: Categories, Price, Sort, Sizes, On Sale, Colors (last -
            usually the longest list). */}
        {DATA_categories.length > 0 && renderTabsCategories()}
        {hasPrice && renderTabsPriceRange()}
        {showSorting && renderTabsSortOrder()}
        {DATA_sizes.length > 0 && renderTabsSize()}
        {/* Catalogue websites have no discounts/sales - hide the On Sale switch there. */}
        {!isCatalogue && <div className="py-3">
          <MySwitch
            label="On Sale Only"
            desc="Discounted items"
            enabled={isOnSale}
            onChange={handleChangeOnSale}
          />
        </div>}
        {DATA_colors.length > 0 && renderTabsColor()}
      </div>
    </div>
  );
};

export default SidebarFilters;
