"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { adjustProductStock } from "../products/actions";
import { CheckIcon } from "@heroicons/react/24/outline";

const StockInput: React.FC<{ id: string; stock: number }> = ({ id, stock }) => {
  const router = useRouter();
  const [value, setValue] = useState(String(stock));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keep in sync when the list refreshes (another tab, or after our own save).
  useEffect(() => setValue(String(stock)), [stock]);

  const parsed = Number(value);
  const valid = value.trim() !== "" && Number.isInteger(parsed) && parsed >= 0;
  const isChanged = valid && parsed !== stock;

  const save = async () => {
    if (!isChanged || saving) return;
    setSaving(true);
    setError(null);
    try {
      await adjustProductStock(id, parsed);
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
      router.refresh();
    } catch (e: any) {
      setError(e?.message || "Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="flex items-center gap-1.5 sm:gap-2">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          value={value}
          aria-label="New stock quantity"
          aria-invalid={!valid}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              save();
            } else if (e.key === "Escape") {
              setValue(String(stock));
            }
          }}
          className={`w-16 sm:w-20 px-2 sm:px-3 py-1.5 text-xs font-mono font-bold rounded-xl border bg-slate-50/50 dark:bg-slate-800/40 text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 ${
            valid
              ? "border-slate-200 dark:border-slate-800 focus:ring-indigo-500/20 focus:border-indigo-500"
              : "border-rose-300 dark:border-rose-800 focus:ring-rose-500/20 focus:border-rose-500"
          }`}
        />
        <button
          type="button"
          onClick={save}
          disabled={saving || !isChanged}
          className={`inline-flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all shadow-2xs whitespace-nowrap ${
            saved
              ? "bg-emerald-600 text-white"
              : isChanged
              ? "bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer active:scale-95"
              : "bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed opacity-60"
          }`}
        >
          {saving ? (
            "Saving…"
          ) : (
            <>
              <CheckIcon className="w-3.5 h-3.5" />
              <span className="sr-only sm:not-sr-only">{saved ? "Saved" : "Save"}</span>
            </>
          )}
        </button>
      </div>
      {error && <p className="mt-1 text-[11px] font-bold text-rose-600">{error}</p>}
    </div>
  );
};

export default StockInput;
