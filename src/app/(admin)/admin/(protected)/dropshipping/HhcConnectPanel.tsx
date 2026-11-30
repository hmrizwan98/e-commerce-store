"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowTopRightOnSquareIcon, CheckCircleIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import type { HhcConnectionView } from "@/lib/integrations/hhc/hhc-connection";
import { connectHhcAction, disconnectHhcAction } from "./actions";

const card = "bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 space-y-4";
const input = "w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent";
const label = "block text-sm font-medium mb-1";

export default function HhcConnectPanel({ initial, defaultWebsiteUrl }: { initial: HhcConnectionView; defaultWebsiteUrl: string }) {
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [appKey, setAppKey] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState(initial.websiteUrl || defaultWebsiteUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(!initial.connected);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await connectHhcAction({ appKey, websiteUrl });
      if (!r.success) return setError(r.error);
      setView(r.view);
      setAppKey("");
      setEditing(false);
      toast.success("HHC connected");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!confirm("Disconnect HHC from this store? Products you already imported stay in your store.")) return;
    setBusy(true);
    try {
      const r = await disconnectHhcAction();
      if (!r.success) return toast.error(r.error);
      setView({ ...view, connected: false, keyHint: null, appName: "", connectedAt: null, unreadable: false });
      setEditing(true);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (view.connected && !editing) {
    return (
      <div className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircleIcon className="w-6 h-6 text-green-600 shrink-0" />
            <div className="text-sm">
              <p className="font-semibold">Connected to HHC{view.appName ? ` - ${view.appName}` : ""}</p>
              <p className="text-neutral-500">
                App key {view.keyHint} · {view.websiteUrl}
                {view.connectedAt ? ` · since ${new Date(view.connectedAt).toLocaleDateString()}` : ""}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setEditing(true)} className="px-4 py-2 rounded-full border border-neutral-300 dark:border-neutral-700 text-sm">
              Change key
            </button>
            <button type="button" disabled={busy} onClick={disconnect} className="px-4 py-2 rounded-full border border-red-300 text-red-600 text-sm disabled:opacity-50">
              Disconnect
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={connect} className={card}>
      <h2 className="font-semibold">Connect your HHC account</h2>
      {view.unreadable && (
        <p className="flex gap-2 text-sm text-amber-700"><ExclamationTriangleIcon className="w-5 h-5 shrink-0" /> The saved HHC key can&apos;t be read any more - please connect again.</p>
      )}
      {!view.encryptionReady && (
        <p className="flex gap-2 text-sm text-amber-700"><ExclamationTriangleIcon className="w-5 h-5 shrink-0" /> Secure key storage is not set up on the server yet. Please contact the platform administrator.</p>
      )}
      <ol className="list-decimal pl-5 text-sm text-neutral-600 dark:text-neutral-400 space-y-1">
        <li>
          Log in to your{" "}
          <a href="https://member.hhcdropshipping.com/en/auth/login" target="_blank" rel="noopener noreferrer" className="text-primary-600 underline inline-flex items-center gap-0.5">
            HHC dropshipper account <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
          </a>{" "}
          (no account? register there and wait for approval).
        </li>
        <li>Create an app key for your website in HHC&apos;s API / app settings, using the website address below.</li>
        <li>Paste the key here and click Connect. It is stored encrypted and never shown again.</li>
      </ol>
      <div>
        <label className={label}>HHC app key</label>
        <input className={input} type="password" autoComplete="off" value={appKey} onChange={(e) => setAppKey(e.target.value)} placeholder={view.keyHint ? `Saved ${view.keyHint}` : "Paste your app key"} required />
      </div>
      <div>
        <label className={label}>Your website address</label>
        <input className={input} type="url" value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} required />
        <p className="text-xs text-neutral-500 mt-1">Must match the website you registered the key for in HHC.</p>
      </div>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !view.encryptionReady} className="px-6 py-2.5 rounded-full bg-primary-6000 text-white text-sm font-medium disabled:opacity-50">
          {busy ? "Connecting…" : "Connect"}
        </button>
        {view.connected && (
          <button type="button" onClick={() => setEditing(false)} className="px-4 py-2 rounded-full border border-neutral-300 dark:border-neutral-700 text-sm">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
