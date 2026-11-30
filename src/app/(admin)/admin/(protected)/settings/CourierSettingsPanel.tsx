"use client";

import React, { useState } from "react";
import toast from "react-hot-toast";
import { TruckIcon, ArrowTopRightOnSquareIcon, CheckCircleIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import type { CourierProvider, CourierSettingsView } from "@/lib/courier/courier-settings";
import { updateCourierSettings } from "./actions";

interface Props {
  /** Masked view from the server - saved credentials are shown only as hints. */
  initial: CourierSettingsView;
}

const inputClass =
  "w-full px-4 py-2.5 text-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition-all shadow-xs";
const labelClass = "block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5";

/** Placeholder for a secret field: shows the saved hint, and that blank keeps it. */
function secretPlaceholder(hint: string | null | boolean, fallback: string) {
  if (!hint) return fallback;
  return `Saved ${typeof hint === "string" ? hint : "••••"} - leave blank to keep`;
}

export default function CourierSettingsPanel({ initial }: Props) {
  const [view, setView] = useState<CourierSettingsView>(initial);
  const [provider, setProvider] = useState<CourierProvider>(initial.provider);
  // Secret inputs always start empty: the saved values never come to the browser.
  const [postexToken, setPostexToken] = useState("");
  const [postexPickup, setPostexPickup] = useState(initial.postex.pickupAddress);
  const [postexCity, setPostexCity] = useState(initial.postex.originCity);
  const [leopardsKey, setLeopardsKey] = useState("");
  const [leopardsPass, setLeopardsPass] = useState("");
  const [leopardsCity, setLeopardsCity] = useState(initial.leopards.originCity);
  const [autoBook, setAutoBook] = useState(initial.autoBookOnShip);
  const [autoTrack, setAutoTrack] = useState(initial.autoTrackEnabled);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      const result = await updateCourierSettings({
        provider,
        autoBookOnShip: autoBook,
        autoTrackEnabled: autoTrack,
        ...(provider === "postex"
          ? { postex: { apiToken: postexToken, pickupAddress: postexPickup, originCity: postexCity } }
          : {}),
        ...(provider === "leopards"
          ? { leopards: { apiKey: leopardsKey, apiPassword: leopardsPass, originCity: leopardsCity } }
          : {}),
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setView(result.view);
      setPostexToken("");
      setLeopardsKey("");
      setLeopardsPass("");
      toast.success("Courier settings saved!");
    } catch {
      toast.error("Failed to save courier settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {(view.unreadable || view.legacyPublic || !view.encryptionReady) && (
        <div className="flex gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-sm text-amber-800 dark:text-amber-300">
          <ExclamationTriangleIcon className="w-5 h-5 shrink-0" />
          <div className="space-y-1">
            {!view.encryptionReady && <p>Secure credential storage is not set up on the server yet, so courier keys can&apos;t be saved. Please contact the platform administrator.</p>}
            {view.unreadable && <p>A saved courier key can&apos;t be read any more. Please enter it again and save.</p>}
            {view.legacyPublic && view.encryptionReady && <p>Your courier keys are stored in an older, less secure way. Click <strong>Save Courier Settings</strong> once to move them to secure storage. We also recommend generating new keys in your courier portal.</p>}
          </div>
        </div>
      )}

      {/* Provider Selection */}
      <div>
        <label className={labelClass}>Courier Provider</label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {(
            [
              { id: "none", label: "Self-managed", icon: "📦", desc: "Manual tracking" },
              { id: "postex", label: "PostEx", icon: "🟠", desc: "postex.pk" },
              { id: "leopards", label: "Leopards", icon: "🐆", desc: "leopardscourier.com" },
              { id: "trax", label: "Trax / Sonic", icon: "⚡", desc: "Coming soon" },
            ] as { id: CourierProvider; label: string; icon: string; desc: string }[]
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={opt.id === "trax"}
              onClick={() => setProvider(opt.id)}
              className={`relative flex flex-col items-center gap-1 p-3 rounded-2xl border-2 text-center transition-all text-sm font-semibold
                ${provider === opt.id
                  ? "border-primary-500 bg-primary-50 dark:bg-primary-950/30 text-primary-700 dark:text-primary-300 shadow"
                  : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600"
                }
                ${opt.id === "trax" ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}
              `}
            >
              <span className="text-2xl">{opt.icon}</span>
              <span>{opt.label}</span>
              <span className="text-xs font-normal text-slate-400">{opt.desc}</span>
              {provider === opt.id && (
                <CheckCircleIcon className="absolute top-2 right-2 w-4 h-4 text-primary-500" />
              )}
            </button>
          ))}
        </div>
      </div>

      {provider === "none" && (view.postex.tokenHint || view.leopards.keyHint) && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          Saving with &quot;Self-managed&quot; removes your saved courier keys from this store.
        </p>
      )}

      {/* PostEx Fields */}
      {provider === "postex" && (
        <div className="space-y-4 p-5 rounded-2xl bg-orange-50 dark:bg-orange-950/20 border border-orange-200/60 dark:border-orange-800/40">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="font-bold text-sm text-orange-700 dark:text-orange-400">🟠 PostEx Integration</h3>
            <a
              href="https://merchant.postex.pk/register"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline"
            >
              Create PostEx Account <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
            </a>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            After creating your PostEx merchant account (requires NTN + WhatsApp number), go to{" "}
            <strong>Settings → API Token</strong> in your merchant portal to get your API token.
          </p>
          <div>
            <label className={labelClass}>API Token *</label>
            <input
              type="password"
              value={postexToken}
              onChange={(e) => setPostexToken(e.target.value)}
              placeholder={secretPlaceholder(view.postex.tokenHint, "Paste your PostEx API token")}
              autoComplete="off"
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Pickup Address</label>
              <input value={postexPickup} onChange={(e) => setPostexPickup(e.target.value)} placeholder="Your warehouse address" className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Origin City</label>
              <input value={postexCity} onChange={(e) => setPostexCity(e.target.value)} placeholder="e.g. Karachi" className={inputClass} />
            </div>
          </div>
        </div>
      )}

      {/* Leopards Fields */}
      {provider === "leopards" && (
        <div className="space-y-4 p-5 rounded-2xl bg-yellow-50 dark:bg-yellow-950/20 border border-yellow-200/60 dark:border-yellow-800/40">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="font-bold text-sm text-yellow-700 dark:text-yellow-400">🐆 Leopards Courier Integration</h3>
            <a
              href="https://leopardscourier.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-yellow-600 dark:text-yellow-400 hover:underline"
            >
              Create Leopards Account <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
            </a>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            After creating your Leopards merchant account, go to <strong>Settings → API Management</strong> to find your API Key and API Password.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>API Key *</label>
              <input
                type="password"
                value={leopardsKey}
                onChange={(e) => setLeopardsKey(e.target.value)}
                placeholder={secretPlaceholder(view.leopards.keyHint, "Leopards API Key")}
                autoComplete="off"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>API Password *</label>
              <input
                type="password"
                value={leopardsPass}
                onChange={(e) => setLeopardsPass(e.target.value)}
                placeholder={secretPlaceholder(view.leopards.passwordSaved, "Leopards API Password")}
                autoComplete="new-password"
                className={inputClass}
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>Origin City</label>
            <input value={leopardsCity} onChange={(e) => setLeopardsCity(e.target.value)} placeholder="e.g. Lahore" className={inputClass} />
          </div>
        </div>
      )}

      {/* Trax Coming Soon */}
      {provider === "trax" && (
        <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-center">
          <p className="text-sm text-slate-500">⚡ Trax / Sonic integration is coming soon. No public API documentation is currently available.</p>
        </div>
      )}

      {/* Automation Options */}
      {provider !== "none" && provider !== "trax" && (
        <div className="space-y-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700">
          <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300">⚙️ Automation</h3>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={autoBook}
              onChange={(e) => setAutoBook(e.target.checked)}
              className="w-4 h-4 rounded accent-primary-600"
            />
            <span className="text-sm text-slate-700 dark:text-slate-300">
              Auto-book shipment when order status changes to <strong>Shipped</strong>
            </span>
          </label>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={autoTrack}
              onChange={(e) => setAutoTrack(e.target.checked)}
              className="w-4 h-4 rounded accent-primary-600"
            />
            <span className="text-sm text-slate-700 dark:text-slate-300">
              Show live tracking timeline on order detail page
            </span>
          </label>
        </div>
      )}

      <button
        type="button"
        onClick={handleSave}
        disabled={saving}
        className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-primary-600 hover:bg-primary-700 text-white text-sm font-bold shadow transition-all disabled:opacity-60"
      >
        <TruckIcon className="w-4 h-4" />
        {saving ? "Saving…" : "Save Courier Settings"}
      </button>
    </div>
  );
}

