"use client";

import React, { useTransition } from "react";
import { useRouter } from "next/navigation";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // reset() alone doesn't re-fetch server data - refresh the route first so "Try again" works.
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="text-neutral-500">Please try again, or come back later.</p>
      <button
        type="button"
        onClick={() => startTransition(() => { router.refresh(); reset(); })}
        disabled={isPending}
        className="px-4 py-2 rounded-full bg-primary-6000 text-white text-sm font-medium"
      >
        Try again
      </button>
    </div>
  );
}
