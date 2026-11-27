"use client";

import { Popover, Transition } from "@/app/headlessui";
import React, { FC, Fragment, useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { MagnifyingGlassIcon, XMarkIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { searchLiveProducts, type LiveSearchResult } from "@/app/search/actions";
import { useFormatMoney } from "@/lib/currency/CurrencyContext";

interface Props {
  className?: string;
}

const SearchDropdown: FC<Props> = ({ className = "" }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const formatMoney = useFormatMoney();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LiveSearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Debounced live search: triggers 250ms after the user stops typing
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const timer = setTimeout(async () => {
      try {
        const hits = await searchLiveProducts(trimmed, 5);
        setResults(hits);
      } catch {
        setResults([]);
      } finally {
        setIsLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [query]);

  const handleSearchSubmit = (e: React.FormEvent, closePopover?: () => void) => {
    e.preventDefault();
    if (closePopover) {
      closePopover();
    }
    const trimmed = query.trim();
    if (trimmed) {
      router.push(`/search?q=${encodeURIComponent(trimmed)}`);
    } else {
      router.push("/search");
    }
  };

  return (
    <Popover className={`relative ${className}`}>
      {({ open, close }) => {
        if (open) {
          setTimeout(() => {
            inputRef.current?.focus();
          }, 100);
        }

        return (
          <>
            <Popover.Button
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none flex items-center justify-center transition-colors"
              aria-label="Open search bar"
            >
              <MagnifyingGlassIcon className="w-5 h-5 sm:w-5.5 sm:h-5.5" />
            </Popover.Button>

            <Transition
              show={open}
              as={Fragment}
              enter="transition ease-out duration-200"
              enterFrom="opacity-0 translate-y-1"
              enterTo="opacity-100 translate-y-0"
              leave="transition ease-in duration-150"
              leaveFrom="opacity-100 translate-y-0"
              leaveTo="opacity-0 translate-y-1"
            >
              <Popover.Panel
                static
                className="fixed inset-x-0 top-0 z-50 p-3 sm:p-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-2xl border-b border-slate-200 dark:border-slate-800 md:static md:inset-auto md:absolute md:right-0 md:top-full md:mt-3 md:w-[440px] md:p-4 md:rounded-3xl md:border md:shadow-2xl md:bg-white md:dark:bg-slate-900"
              >
                <form
                  action="/search"
                  method="GET"
                  onSubmit={(e) => handleSearchSubmit(e, close)}
                  className="flex items-center gap-2 w-full max-w-2xl mx-auto"
                >
                  <div className="relative flex-1 flex items-center bg-slate-100 dark:bg-slate-800/90 rounded-full px-3.5 py-2 border border-slate-200 dark:border-slate-700 focus-within:ring-2 focus-within:ring-sky-500/20 focus-within:border-sky-500 transition-all">
                    <MagnifyingGlassIcon className="w-4 h-4 sm:w-5 sm:h-5 text-slate-400 mr-2 flex-shrink-0" />
                    <input
                      ref={inputRef}
                      name="q"
                      type="text"
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck="false"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search products, brands, collections..."
                      className="w-full bg-transparent border-0 focus:outline-none focus:ring-0 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 p-0 [&::-webkit-search-cancel-button]:hidden"
                      autoFocus
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuery("");
                          setResults([]);
                          inputRef.current?.focus();
                        }}
                        className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 mr-1 flex-shrink-0 cursor-pointer"
                        aria-label="Clear search text"
                      >
                        <XMarkIcon className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    className="px-3.5 sm:px-4 py-2 text-xs font-bold rounded-full bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 transition-colors shadow-xs flex-shrink-0 cursor-pointer"
                  >
                    Search
                  </button>

                  <button
                    type="button"
                    onClick={() => close()}
                    className="p-2 rounded-full text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors md:hidden flex-shrink-0 cursor-pointer"
                    aria-label="Close search bar"
                  >
                    <XMarkIcon className="w-5 h-5" />
                  </button>
                </form>

                {/* Debounced Live Results Dropdown */}
                {query.trim().length >= 2 && (
                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    {isLoading ? (
                      <div className="py-5 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                        <span className="w-3.5 h-3.5 border-2 border-slate-300 border-t-slate-700 dark:border-t-slate-200 rounded-full animate-spin" />
                        <span>Searching catalog...</span>
                      </div>
                    ) : results.length > 0 ? (
                      <div className="space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 pb-1">
                          Products ({results.length})
                        </div>
                        {results.map((product) => (
                          <Link
                            key={product.id}
                            href={`/product/${product.slug}` as any}
                            onClick={() => close()}
                            className="flex items-center gap-3 p-2 rounded-2xl hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-colors group"
                          >
                            <div className="relative w-11 h-11 rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-800 shrink-0 border border-slate-200/60 dark:border-slate-700/60">
                              {product.image ? (
                                <Image
                                  fill
                                  sizes="44px"
                                  src={product.image}
                                  className="object-contain"
                                  alt={product.name}
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-slate-300">
                                  <MagnifyingGlassIcon className="w-4 h-4" />
                                </div>
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
                                {product.name}
                              </p>
                              <p className="text-[11px] font-bold text-slate-900 dark:text-slate-200 mt-0.5">
                                {formatMoney(product.price)}
                              </p>
                            </div>
                            <ChevronRightIcon className="w-4 h-4 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                          </Link>
                        ))}
                        <button
                          type="button"
                          onClick={(e) => handleSearchSubmit(e, close)}
                          className="w-full mt-2 pt-2 pb-1 text-center text-xs font-bold text-slate-900 dark:text-white hover:text-sky-600 dark:hover:text-sky-400 transition-colors flex items-center justify-center gap-1 cursor-pointer border-t border-slate-100 dark:border-slate-800/80"
                        >
                          <span>View all results for &ldquo;{query.trim()}&rdquo;</span>
                          <span aria-hidden>→</span>
                        </button>
                      </div>
                    ) : (
                      <div className="py-4 text-center">
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          No products found for &ldquo;{query.trim()}&rdquo;
                        </p>
                        <button
                          type="button"
                          onClick={(e) => handleSearchSubmit(e, close)}
                          className="mt-1 text-xs font-bold text-sky-600 hover:underline cursor-pointer"
                        >
                          Search full catalog anyway →
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </Popover.Panel>
            </Transition>
          </>
        );
      }}
    </Popover>
  );
};

export default SearchDropdown;
