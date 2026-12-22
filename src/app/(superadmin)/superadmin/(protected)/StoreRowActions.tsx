"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { setStoreStatus, archiveStore, restoreStore, resetStoreAdminPassword } from "./actions";
import type { StoreStatus } from "@/types/store";
import { ArrowPathIcon, KeyIcon, LockClosedIcon, CheckBadgeIcon, ArchiveBoxIcon } from "@heroicons/react/24/outline";
import ConfirmModal from "./ConfirmModal";

const StoreRowActions: React.FC<{ id: string; status: StoreStatus }> = ({ id, status }) => {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [current, setCurrent] = useState(status);
  const [resetResult, setResetResult] = useState<{ adminEmail: string; emailSent: boolean } | null>(null);

  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);

  const toggle = () => {
    const next: StoreStatus = current === "active" ? "suspended" : "active";
    startTransition(async () => {
      try {
        await setStoreStatus(id, next);
        setCurrent(next);
        toast.success(next === "active" ? "Store activated" : "Store suspended");
      } catch {
        toast.error("Failed to update store status");
      }
    });
  };

  const executeResetPassword = () => {
    setResetConfirmOpen(false);
    startTransition(async () => {
      try {
        const result = await resetStoreAdminPassword(id);
        setResetResult(result);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to reset password");
      }
    });
  };

  const executeArchive = () => {
    setArchiveConfirmOpen(false);
    startTransition(async () => {
      try {
        await archiveStore(id);
        setCurrent("archived");
        toast.success("Store archived");
        router.refresh();
      } catch {
        toast.error("Failed to archive store");
      }
    });
  };

  const handleRestore = () => {
    startTransition(async () => {
      try {
        await restoreStore(id, "active");
        setCurrent("active");
        toast.success("Store restored");
        router.refresh();
      } catch {
        toast.error("Failed to restore store");
      }
    });
  };

  if (resetResult) {
    return (
      <div className="text-right text-xs space-y-1 bg-amber-500/10 p-2.5 rounded-xl border border-amber-500/30">
        <div className="text-neutral-500 font-mono">{resetResult.adminEmail}</div>
        <div>
          {resetResult.emailSent ? (
            <span className="text-emerald-700 dark:text-emerald-300 font-bold">✓ Reset link emailed</span>
          ) : (
            <span className="text-amber-700 dark:text-amber-300 font-bold">⚠ Email not delivered - check logs</span>
          )}
        </div>
        <button
          type="button"
          className="text-amber-700 dark:text-amber-300 font-bold hover:underline"
          onClick={() => setResetResult(null)}
        >
          Done
        </button>
      </div>
    );
  }

  if (current === "archived") {
    return (
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={isPending}
          onClick={handleRestore}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-xs hover:bg-emerald-700 disabled:opacity-50 transition-colors"
        >
          <ArrowPathIcon className="w-3.5 h-3.5" />
          <span>Restore</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
      <button
        type="button"
        disabled={isPending}
        onClick={toggle}
        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all disabled:opacity-50 ${
          current === "active"
            ? "border border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
            : "bg-emerald-600 text-white hover:bg-emerald-700"
        }`}
      >
        {current === "active" ? (
          <>
            <LockClosedIcon className="w-3.5 h-3.5" />
            <span>Suspend</span>
          </>
        ) : (
          <>
            <CheckBadgeIcon className="w-3.5 h-3.5" />
            <span>Activate</span>
          </>
        )}
      </button>

      <button
        type="button"
        disabled={isPending}
        onClick={() => setResetConfirmOpen(true)}
        className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50 transition-colors"
        title="Reset admin password"
        aria-label="Reset admin password"
      >
        <KeyIcon className="w-4 h-4" />
      </button>

      <button
        type="button"
        disabled={isPending}
        onClick={() => setArchiveConfirmOpen(true)}
        className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-red-600 hover:border-red-300 hover:bg-red-500/10 disabled:opacity-50 transition-colors"
        title="Archive store"
        aria-label="Archive store"
      >
        <ArchiveBoxIcon className="w-4 h-4" />
      </button>

      {/* Confirmation Modals */}
      <ConfirmModal
        isOpen={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={executeResetPassword}
        title="Reset Admin Password?"
        message="Reset this store's admin password? The current password will stop working immediately and a temporary password will be generated."
        confirmText="Reset Password"
        variant="warning"
        isLoading={isPending}
      />

      <ConfirmModal
        isOpen={archiveConfirmOpen}
        onClose={() => setArchiveConfirmOpen(false)}
        onConfirm={executeArchive}
        title="Archive Store?"
        message="Archive this store? It will disappear from the active store list, but its data is kept safely and this action can be reversed."
        confirmText="Archive Store"
        variant="warning"
        isLoading={isPending}
      />
    </div>
  );
};

export default StoreRowActions;

