"use client";

import React, { useState } from "react";
import toast from "react-hot-toast";
import { TruckIcon, ArrowTopRightOnSquareIcon, CheckCircleIcon } from "@heroicons/react/24/outline";
import type { ShippingSettings } from "@/types/site-settings";

type CourierProvider = "none" | "postex" | "leopards" | "trax";

interface CourierConfig {
  provider: CourierProvider;
  postex?: { apiToken: string; pickupAddress?: string; originCity?: string };
  leopards?: { apiKey: string; apiPassword: string; originCity?: string };
  autoBookOnShip?: boolean;
  autoTrackEnabled?: boolean;
}

interface Props {
  initial?: ShippingSettings["courier"];
  onSave: (cfg: ShippingSettings["courier"]) => Promise<void>;
}

const inputClass =
  "w-full px-4 py-2.5 text-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition-all shadow-xs";
const labelClass = "block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5";

export default function CourierSettingsPanel({ initial, onSave }: Props) {
  const [provider, setProvider] = useState<CourierProvider>(initial?.provider ?? "none");
  const [postexToken, setPostexToken] = useState(initial?.postex?.apiToken ?? "");
  const [postexPickup, setPostexPickup] = useState(initial?.postex?.pickupAddress ?? "");
  const [postexCity, setPostexCity] = useState(initial?.postex?.originCity ?? "");
  const [leopardsKey, setLeopardsKey] = useState(initial?.leopards?.apiKey ?? "");
  const [leopardsPass, setLeopardsPass] = useState(initial?.leopards?.apiPassword ?? "");
  const [leopardsCity, setLeopardsCity] = useState(initial?.leopards?.originCity ?? "");
  const [autoBook, setAutoBook] = useState(initial?.autoBookOnShip ?? false);
  const [autoTrack, setAutoTrack] = useState(initial?.autoTrackEnabled ?? true);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      const cfg: ShippingSettings["courier"] = {
        provider,
        autoBookOnShip: autoBook,
        autoTrackEnabled: autoTrack,
        ...(provider === "postex" && postexToken
          ? { postex: { apiToken: postexToken, pickupAddress: postexPickup || undefined, originCity: postexCity || undefined } }
          : {}),
        ...(provider === "leopards" && leopardsKey
          ? { leopards: { apiKey: leopardsKey, apiPassword: leopardsPass, originCity: leopardsCity || undefined } }
          : {}),
      };
      await onSave(cfg);
      toast.success("Courier settings saved!");
    } catch {
      toast.error("Failed to save courier settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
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
              placeholder="Paste your PostEx API token"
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
                placeholder="Leopards API Key"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>API Password *</label>
              <input
                type="password"
                value={leopardsPass}
                onChange={(e) => setLeopardsPass(e.target.value)}
                placeholder="Leopards API Password"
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

