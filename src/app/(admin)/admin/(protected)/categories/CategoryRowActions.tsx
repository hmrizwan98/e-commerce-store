"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { softDeleteCategory, restoreCategory } from "./actions";
import { PencilSquareIcon, TrashIcon, ArrowPathIcon } from "@heroicons/react/24/outline";

const CategoryRowActions: React.FC<{ id: string; slug?: string; trashed: boolean }> = ({
  id,
  slug,
  trashed,
}) => {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const handleClick = async () => {
    if (!trashed && !confirm("Move this category to Trash?")) return;
    setLoading(true);
    try {
      if (trashed) await restoreCategory(id, slug);
      else await softDeleteCategory(id, slug);
      router.refresh();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-end gap-1.5">
      {!trashed && (
        <Link
          prefetch={false}
          href={`/admin/categories/${id}/edit` as any}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors"
          title="Edit category"
        >
          <PencilSquareIcon className="w-3.5 h-3.5 text-slate-500" />
          <span>Edit</span>
        </Link>
      )}

      <button
        onClick={handleClick}
        disabled={loading}
        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 ${
          trashed
            ? "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100"
            : "text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100"
        }`}
        title={trashed ? "Restore category" : "Move to trash"}
      >
        {trashed ? (
          <>
            <ArrowPathIcon className="w-3.5 h-3.5 text-emerald-600" />
            <span>Restore</span>
          </>
        ) : (
          <>
            <TrashIcon className="w-3.5 h-3.5 text-rose-500" />
            <span>Delete</span>
          </>
        )}
      </button>
    </div>
  );
};

export default CategoryRowActions;
