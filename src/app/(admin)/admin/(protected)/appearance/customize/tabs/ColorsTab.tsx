"use client";

import React from "react";
import type { SystemThemeConfig } from "@/lib/theme/theme-types";
import type { ThemeColors, ThemeDarkColors } from "@/types/theme";
import { darkPalette, isStoreDark } from "@/lib/theme/dark-mode";

export interface TabProps {
  draft: SystemThemeConfig;
  onChange: (patch: Partial<SystemThemeConfig>) => void;
}

const HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function ColorField({
  label,
  value,
  fallback,
  onChange,
}: {
  label: string;
  value?: string;
  fallback: string;
  onChange: (hex: string) => void;
}) {
  const safeValue = value && HEX_RE.test(value) ? value : fallback;

  return (
    <div className="space-y-1 min-w-0 w-full">
      <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
        {label}
      </label>
      <div className="flex items-center gap-1.5 min-w-0 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-1.5 shadow-2xs focus-within:ring-2 focus-within:ring-indigo-500/20 focus-within:border-indigo-500 transition-all">
        {/* Visual Color Swatch Box */}
        <div
          className="w-6 h-6 rounded-lg shrink-0 border border-slate-300 dark:border-slate-700 relative overflow-hidden shadow-2xs cursor-pointer"
          style={{ backgroundColor: safeValue }}
          title={`Click to pick color (${safeValue})`}
        >
          <input
            type="color"
            value={safeValue}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
          />
        </div>
        {/* Hex Code Input Field */}
        <input
          type="text"
          value={value ?? ""}
          placeholder={fallback}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "" || HEX_RE.test(v)) onChange(v);
          }}
          style={{ border: "none", outline: "none", boxShadow: "none" }}
          className="w-full min-w-0 bg-transparent text-xs font-mono font-bold text-slate-800 dark:text-slate-100 border-none outline-none ring-0 focus:outline-none focus:ring-0 focus:border-none shadow-none px-1"
        />
      </div>
    </div>
  );
}

const LIGHT_FIELDS: { key: keyof ThemeColors; label: string; fallback: string }[] = [
  { key: "primary", label: "Primary", fallback: "#0284c7" },
  // Secondary / Accent are saved and exposed as --c-secondary-* / --c-accent-*, but none of the
  // current storefront designs use them (see note under the fields).
  { key: "secondary", label: "Secondary", fallback: "#16a34a" },
  { key: "accent", label: "Accent", fallback: "#7c3aed" },
  { key: "background", label: "Background", fallback: "#ffffff" },
  { key: "surface", label: "Surface", fallback: "#f8fafc" },
  { key: "card", label: "Card", fallback: "#ffffff" },
  { key: "border", label: "Border", fallback: "#e5e7eb" },
  { key: "heading", label: "Heading Text", fallback: "#111827" },
  { key: "text", label: "Body Text", fallback: "#111827" },
  { key: "mutedText", label: "Muted Text", fallback: "#6b7280" },
  { key: "buttonBackground", label: "Button Background", fallback: "#0f172a" },
  { key: "buttonText", label: "Button Text", fallback: "#f8fafc" },
];

/** Dark colours. Empty = automatic (shown as the placeholder) - derived so everything stays readable. */
const DARK_FIELDS: { key: keyof ThemeDarkColors; label: string; auto: Exclude<keyof ReturnType<typeof darkPalette>, "adjusted"> }[] = [
  { key: "background", label: "Background", auto: "background" },
  { key: "surface", label: "Surface", auto: "surface" },
  { key: "card", label: "Card", auto: "card" },
  { key: "border", label: "Border", auto: "border" },
  { key: "heading", label: "Heading Text", auto: "heading" },
  { key: "text", label: "Body Text", auto: "text" },
  { key: "mutedText", label: "Muted Text", auto: "muted" },
  { key: "primary", label: "Primary", auto: "primary" },
  { key: "link", label: "Links", auto: "link" },
  { key: "buttonBackground", label: "Button Background", auto: "btnBg" },
  { key: "buttonText", label: "Button Text", auto: "btnText" },
  { key: "headerBackground", label: "Header Background", auto: "headerBg" },
  { key: "footerBackground", label: "Footer Background", auto: "footerBg" },
  { key: "topBarBackground", label: "Top Bar Background", auto: "topBarBg" },
];

export default function ColorsTab({ draft, onChange }: TabProps) {
  const colors = draft.colors ?? {};
  const darkColors = draft.darkColors ?? {};
  const isDark = isStoreDark(draft);
  const autoDark = darkPalette(colors, darkColors, {
    primary: "#0284c7",
    link: "#0284c7",
    linkHover: "#0369a1",
    button: "#0f172a",
    buttonHover: "#1e293b",
    buttonText: "#f8fafc",
  });
  const setMode = (mode: "light" | "dark") => onChange({ darkMode: { ...draft.darkMode, mode } });
  const hasCustomDark = DARK_FIELDS.some((f) => Boolean((darkColors as Record<string, string | undefined>)[f.key]));
  // "" = automatic (an explicit empty value, so a saved custom colour is really cleared).
  const resetDark = () => onChange({ darkColors: Object.fromEntries(DARK_FIELDS.map((f) => [f.key, ""])) as ThemeDarkColors });
  const adjustedLabels = autoDark.adjusted.map((k) => DARK_FIELDS.find((f) => f.key === k)?.label ?? k);

  return (
    <div className="space-y-6 w-full min-w-0">
      <div>
        <h2 className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-slate-100">Colors &amp; Palette</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Customize your store&apos;s colors. All inputs update live in real-time.
        </p>
      </div>

      <div>
        <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">Light mode colors</h3>
        <p className="text-[11px] text-slate-500 mt-0.5">
          Used when the website is in Light mode. Switching to Dark and back never changes them.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 w-full min-w-0">
        {LIGHT_FIELDS.map((f) => (
          <ColorField
            key={f.key}
            label={f.label}
            value={(colors as any)[f.key]}
            fallback={f.fallback}
            onChange={(hex) => onChange({ colors: { ...colors, [f.key]: hex } })}
          />
        ))}
      </div>

      <p className="text-[11px] text-slate-500 -mt-2">
        Secondary and Accent are saved for future designs - the current storefront designs don&apos;t use them yet, so changing them has no visible effect.
      </p>

      <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-4 w-full min-w-0">
        <div>
          <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">Website color mode</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Applies to the whole storefront - every page, header, footer, cart and checkout. Visitors can&apos;t change it.
          </p>
        </div>
        <div role="radiogroup" aria-label="Website color mode" className="grid grid-cols-2 gap-2">
          {(["light", "dark"] as const).map((mode) => {
            const active = (mode === "dark") === isDark;
            return (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setMode(mode)}
                className={`flex items-center gap-2 rounded-xl border p-2.5 text-left text-xs font-bold transition-all ${
                  active
                    ? "border-indigo-500 ring-2 ring-indigo-500/20 text-slate-900 dark:text-slate-100"
                    : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300"
                }`}
              >
                <span
                  aria-hidden
                  className="flex h-7 w-10 shrink-0 flex-col justify-center gap-1 rounded-md border border-slate-300 px-1.5"
                  style={{ background: mode === "dark" ? autoDark.background : colors.background || "#ffffff" }}
                >
                  <span className="h-1 w-6 rounded-full" style={{ background: mode === "dark" ? autoDark.heading : colors.heading || "#111827" }} />
                  <span className="h-1 w-4 rounded-full" style={{ background: mode === "dark" ? autoDark.btnBg : colors.buttonBackground || colors.primary || "#0f172a" }} />
                </span>
                {mode === "dark" ? "Dark" : "Light"}
              </button>
            );
          })}
        </div>

        {isDark && (
          <div className="space-y-3 pt-1">
            <div className="flex flex-col items-start gap-2">
              <p className="text-[11px] text-slate-500">
                Dark colours are set automatically so text, links and buttons stay easy to read. Change any of them below, or clear a
                field to go back to automatic.
              </p>
              {hasCustomDark && (
                <button
                  type="button"
                  onClick={resetDark}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Use recommended dark colors
                </button>
              )}
            </div>
            {adjustedLabels.length > 0 && (
              <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                <strong>Not readable on a dark page, so the website uses a readable colour instead:</strong> {adjustedLabels.join(", ")}.
                Pick a different colour or click <strong>Use recommended dark colors</strong>.
              </p>
            )}
            <div className="grid grid-cols-2 gap-3 w-full min-w-0">
              {DARK_FIELDS.map((f) => (
                <ColorField
                  key={f.key}
                  label={f.label}
                  value={(darkColors as Record<string, string | undefined>)[f.key]}
                  fallback={autoDark[f.auto]}
                  onChange={(hex) => onChange({ darkColors: { ...darkColors, [f.key]: hex } })}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
