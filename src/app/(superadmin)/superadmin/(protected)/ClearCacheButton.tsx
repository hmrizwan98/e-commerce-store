"use client";

import React, { useState, useTransition } from "react";
import toast from "react-hot-toast";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import ConfirmModal from "./ConfirmModal";
import { clearAllStoreCachesAction, clearStoreCacheAction } from "./cache-actions";

/**
 * Super Admin "Clear storefront cache" - for one store (storeId given) or every store.
 * Store admins never see this: their saves clear their own store's cache automatically.
 */
export default function ClearCacheButton({ storeId, storeName }: { storeId?: string; storeName?: string }) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const allStores = !storeId;

  const run = () => {
    startTransition(async () => {
      try {
        const res = allStores ? await clearAllStoreCachesAction() : await clearStoreCacheAction(storeId!);
        if (res.ok) {
          toast.success(allStores ? "Storefront cache cleared for all stores." : "Storefront cache cleared for this store.");
          setOpen(false);
        } else {
          toast.error(res.error);
        }
      } catch {
        toast.error("Couldn't clear the cache - try again.");
      }
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={isPending}
        className="inline-flex shrink-0 whitespace-nowrap items-center gap-2 px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-bold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-60 transition-colors"
      >
        <ArrowPathIcon className={`w-4 h-4 ${isPending ? "animate-spin" : ""}`} />
        {allStores ? "Clear cache for all stores" : "Clear storefront cache"}
      </button>
      <ConfirmModal
        isOpen={open}
        onClose={() => setOpen(false)}
        onConfirm={run}
        isLoading={isPending}
        variant={allStores ? "warning" : "info"}
        title={allStores ? "Clear the storefront cache of every store?" : `Clear the storefront cache of ${storeName || "this store"}?`}
        message={
          (allStores
            ? "Every store's next page views will load fresh from the database, then get cached again. "
            : "This store's next page views will load fresh from the database, then get cached again. ") +
          "Normally not needed - saves in Store Admin clear the cache automatically. Use it after editing data directly in the Firebase console, or if a storefront looks out of date. Nothing is deleted."
        }
        confirmText="Clear cache"
      />
    </>
  );
}
