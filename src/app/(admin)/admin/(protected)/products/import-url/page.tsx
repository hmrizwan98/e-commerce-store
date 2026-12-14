import React from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { getAllCategoriesForAdmin } from "@/lib/firebase/repositories/categories";
import UrlImporter from "./UrlImporter";

export const dynamic = "force-dynamic";
// Importing copies the pictures into the store's storage - give the action room on Vercel.
export const maxDuration = 60;

export default async function ImportFromUrlPage() {
  const categories = (await getAllCategoriesForAdmin()).map((c) => ({ id: c.id, name: c.name, parentId: c.parentId ?? null }));
  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <Link
          prefetch={false}
          href="/admin/products"
          className="p-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800"
          title="Back to products"
          aria-label="Back to products"
        >
          <ArrowLeftIcon className="w-5 h-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">Import from a link</h1>
          <p className="text-sm text-neutral-500 mt-1 max-w-3xl">
            Paste the link of a product page from any website. We read its name, pictures, price, options and description, show
            you a preview, and add it to your store with your own price - one product or many at once.
          </p>
        </div>
      </div>
      <UrlImporter categories={categories} />
    </div>
  );
}
