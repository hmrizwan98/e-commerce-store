"use client";

import React, { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Store Admin error boundary. `reset()` alone only re-renders the broken client tree - it does
 * NOT re-fetch the server page, so "Try again" used to do nothing after a server error. We
 * refresh the route data first, then reset. The usual cause is temporary (slow database, a
 * daily database limit, a new deploy), so say that plainly instead of a bare "something broke".
 */
export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [tries, setTries] = useState(0);

  useEffect(() => {
    console.error("Admin page error", error.digest ?? "", error);
  }, [error]);

  const retry = () => {
    setTries((n) => n + 1);
    startTransition(() => {
      router.refresh();
      reset();
    });
  };

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">This page couldn&apos;t load</h1>
      <p className="max-w-md text-sm text-slate-500 dark:text-slate-400">
        The store database didn&apos;t answer in time. This is usually temporary - wait a few seconds and try again.
        Your data is safe.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={retry}
          disabled={isPending}
          className="px-5 py-2.5 rounded-full bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60"
        >
          {isPending ? "Trying…" : "Try again"}
        </button>
        {tries > 0 && (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-full border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200"
          >
            Reload page
          </button>
        )}
      </div>
      {error.digest && <p className="text-[11px] text-slate-400">Error code: {error.digest}</p>}
    </div>
  );
}
