"use client";

import React, { Fragment, useMemo, useState } from "react";
import { Combobox, Transition } from "@headlessui/react";
import {
  CheckIcon,
  ChevronUpDownIcon,
  XMarkIcon,
} from "@heroicons/react/20/solid";

export type ComboOption = {
  value: string;
  label: string;
  /** Small grey text under the label (city, product count...). */
  hint?: string;
  /** Group heading; options with the same group are listed together. */
  group?: string;
  /** Indented under its group (a sub-category). */
  indent?: boolean;
};

export type StoreCategory = { id: string; name: string; parentId: string | null };

/** Store's own categories for a picker, parents followed by their sub-categories. */
export function storeCategoryOptions(categories: StoreCategory[]): ComboOption[] {
  const byName = (a: StoreCategory, b: StoreCategory) => a.name.localeCompare(b.name);
  const parents = categories.filter((c) => !c.parentId || !categories.some((p) => p.id === c.parentId)).sort(byName);
  return parents.flatMap((p) => [
    { value: p.id, label: p.name, group: p.id },
    ...categories
      .filter((c) => c.parentId === p.id)
      .sort(byName)
      .map((c) => ({ value: c.id, label: c.name, hint: `in ${p.name}`, group: p.id, indent: true })),
  ]);
}

/**
 * Searchable dropdown: type to filter, arrow keys + Enter to pick, × to clear.
 * `value === ""` means "nothing chosen" and shows `placeholder`.
 */
export default function FilterCombobox({
  label,
  placeholder,
  options,
  value,
  onChange,
  icon,
  emptyText = "Nothing matches",
  loading = false,
  className = "",
}: {
  label: string;
  placeholder: string;
  options: ComboOption[];
  value: string;
  onChange: (value: string) => void;
  icon?: React.ReactNode;
  emptyText?: string;
  loading?: boolean;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const selected = options.find((o) => o.value === value) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? options.filter((o) =>
          `${o.label} ${o.group ?? ""} ${o.hint ?? ""}`
            .toLowerCase()
            .includes(q),
        )
      : options;
    return list.slice(0, 300);
  }, [options, query]);

  return (
    <Combobox
      value={selected}
      onChange={(o: ComboOption | null) => {
        onChange(o?.value ?? "");
        setQuery("");
      }}
      nullable
    >
      <div className={`relative ${className}`}>
        <Combobox.Label className="sr-only">{label}</Combobox.Label>
        <div className="relative">
          {icon && (
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400">
              {icon}
            </span>
          )}
          <Combobox.Input
            aria-label={label}
            className={`w-full h-11 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm ${icon ? "pl-9" : "pl-3"} pr-16 focus:outline-none focus:ring-2 focus:ring-primary-500/40 focus:border-primary-500 placeholder:text-neutral-500`}
            placeholder={loading ? "Loading…" : placeholder}
            displayValue={(o: ComboOption | null) => o?.label ?? ""}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
          <div className="absolute inset-y-0 right-1 flex items-center">
            {selected && (
              <button
                type="button"
                aria-label={`Clear ${label}`}
                onClick={() => onChange("")}
                className="p-1 rounded-md text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
              >
                <XMarkIcon className="w-4 h-4" />
              </button>
            )}
            <Combobox.Button
              className="p-1 rounded-md text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
              aria-label={`Show ${label} list`}
            >
              <ChevronUpDownIcon className="w-5 h-5" />
            </Combobox.Button>
          </div>
        </div>
        <Transition
          as={Fragment}
          leave="transition ease-in duration-100"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
          afterLeave={() => setQuery("")}
        >
          <Combobox.Options className="absolute z-30 mt-2 max-h-80 w-full min-w-[300px] overflow-auto rounded-xl bg-white dark:bg-neutral-900 py-1 text-sm shadow-xl ring-1 ring-black/5 dark:ring-white/10 focus:outline-none">
            {filtered.length === 0 ? (
              <p className="px-4 py-3 text-neutral-500">
                {loading ? "Loading…" : emptyText}
              </p>
            ) : (
              filtered.map((o, i) => {
                const showGroup =
                  o.group && o.group !== filtered[i - 1]?.group && !o.indent;
                return (
                  <React.Fragment key={o.value}>
                    {showGroup && i > 0 && (
                      <div className="my-1 border-t border-neutral-100 dark:border-neutral-800" />
                    )}
                    <Combobox.Option
                      value={o}
                      className={({ active }) =>
                        `relative cursor-pointer select-none py-2 pr-9 ${o.indent ? "pl-8" : "pl-3"} ${active ? "bg-primary-50 dark:bg-primary-900/30" : ""}`
                      }
                    >
                      {({ selected: isSel }) => (
                        <>
                          <span
                            className={`block truncate ${isSel ? "font-semibold text-primary-700 dark:text-primary-300" : o.indent ? "" : "font-medium"}`}
                          >
                            {o.label}
                          </span>
                          {o.hint && (
                            <span className="block text-xs text-neutral-500">
                              {o.hint}
                            </span>
                          )}
                          {isSel && (
                            <CheckIcon className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-primary-600" />
                          )}
                        </>
                      )}
                    </Combobox.Option>
                  </React.Fragment>
                );
              })
            )}
          </Combobox.Options>
        </Transition>
      </div>
    </Combobox>
  );
}
