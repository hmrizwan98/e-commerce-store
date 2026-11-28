"use client";

import React, { useState } from "react";
import NativeSelect from "@/components/ui/NativeSelect";
import { PlusIcon, TrashIcon, XMarkIcon, SwatchIcon } from "@heroicons/react/24/outline";
import { colorSwatch, hexForColorName, isHexColor, parseColorLine } from "@/lib/products/color-swatch";
import type { ProductAttributeType } from "@/types/product";

export interface AttributeDraft {
  key: string;
  id: string;
  name: string;
  type: ProductAttributeType;
  valuesText: string;
}

interface AttributeEditorProps {
  attributes: AttributeDraft[];
  onAdd: () => void;
  onRemove: (key: string) => void;
  onUpdate: (key: string, patch: Partial<AttributeDraft>) => void;
  inputClass: string;
}

const COMMON_NAMES = ["Color", "Size", "Material", "Style", "Fabric"];
const COLOR_PRESETS = [
  { name: "Golden", hex: "#d4af37" },
  { name: "Silver", hex: "#c0c0c0" },
  { name: "Rose Gold", hex: "#b76e79" },
  { name: "Black", hex: "#000000" },
  { name: "White", hex: "#ffffff" },
  { name: "Navy Blue", hex: "#1e3a8a" },
  { name: "Maroon", hex: "#7f1d1d" },
  { name: "Brown", hex: "#78350f" },
  { name: "Emerald Green", hex: "#10b981" },
];
const SIZE_PRESETS_STANDARD = ["S", "M", "L", "XL"];
const SIZE_PRESETS_FULL = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];
const SIZE_PRESETS_SHOES = ["38", "39", "40", "41", "42", "43"];

export default function AttributeEditor({
  attributes,
  onAdd,
  onRemove,
  onUpdate,
  inputClass,
}: AttributeEditorProps) {
  const [activeInput, setActiveInput] = useState<{ [key: string]: string }>({});
  const [activeHex, setActiveHex] = useState<{ [key: string]: string }>({});
  const [rawModes, setRawModes] = useState<{ [key: string]: boolean }>({});

  const toggleRawMode = (key: string) => {
    setRawModes((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const getLines = (valuesText: string) => {
    return valuesText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
  };

  const setLines = (key: string, lines: string[]) => {
    onUpdate(key, { valuesText: lines.join("\n") });
  };

  // Color-specific helpers
  const getParsedColors = (valuesText: string) => {
    return getLines(valuesText).map((line) => {
      const parsed = parseColorLine(line);
      const hex = parsed.hex ?? hexForColorName(parsed.label) ?? "#d4af37";
      return { raw: line, label: parsed.label, hex };
    });
  };

  const addColorValue = (key: string, label: string, hex?: string) => {
    const trimmed = label.trim();
    if (!trimmed) return;
    const finalHex = hex && isHexColor(hex) ? hex : hexForColorName(trimmed) ?? "#d4af37";
    const current = getLines(attributes.find((a) => a.key === key)?.valuesText ?? "");
    // Avoid duplicate labels
    if (current.some((l) => parseColorLine(l).label.toLowerCase() === trimmed.toLowerCase())) {
      return;
    }
    const newLine = `${trimmed}|${finalHex}`;
    setLines(key, [...current, newLine]);
    setActiveInput((prev) => ({ ...prev, [key]: "" }));
    setActiveHex((prev) => ({ ...prev, [key]: "" }));
  };

  const updateColorHex = (key: string, index: number, newHex: string) => {
    const current = getParsedColors(attributes.find((a) => a.key === key)?.valuesText ?? "");
    if (!current[index]) return;
    current[index].hex = newHex;
    const nextLines = current.map((c) => `${c.label}|${c.hex}`);
    setLines(key, nextLines);
  };

  const removeValueAt = (key: string, index: number) => {
    const current = getLines(attributes.find((a) => a.key === key)?.valuesText ?? "");
    current.splice(index, 1);
    setLines(key, current);
  };

  // Text/Size-specific helpers
  const addTextValue = (key: string, value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const current = getLines(attributes.find((a) => a.key === key)?.valuesText ?? "");
    if (current.some((l) => l.toLowerCase() === trimmed.toLowerCase())) return;
    setLines(key, [...current, trimmed]);
    setActiveInput((prev) => ({ ...prev, [key]: "" }));
  };

  const addPresetValues = (key: string, values: string[]) => {
    const current = getLines(attributes.find((a) => a.key === key)?.valuesText ?? "");
    const next = [...current];
    for (const v of values) {
      if (!next.some((l) => l.toLowerCase() === v.toLowerCase())) {
        next.push(v);
      }
    }
    setLines(key, next);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <span>Attributes &amp; Options</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Define options like Color, Size, or Material. Easily add colors with auto-swatches, visual tags, or click-to-edit pickers (Shopify style).
          </p>
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-bold hover:bg-slate-800 transition-colors shadow-2xs cursor-pointer"
        >
          <PlusIcon className="w-4 h-4" />
          <span>Add option</span>
        </button>
      </div>

      {attributes.length === 0 && (
        <div className="text-center py-8 px-4 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl bg-slate-50/50 dark:bg-slate-900/50">
          <SwatchIcon className="w-8 h-8 mx-auto text-slate-400 mb-2" />
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            No attributes defined yet.
          </p>
          <p className="text-[11px] text-slate-400 mt-1 max-w-sm mx-auto">
            Click &ldquo;Add option&rdquo; to add colors (with live swatches) or sizes for this product.
          </p>
          <button
            type="button"
            onClick={onAdd}
            className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-sky-600 hover:underline cursor-pointer"
          >
            + Add first option
          </button>
        </div>
      )}

      {attributes.map((attr) => {
        const isColor = attr.type === "color";
        const isRaw = Boolean(rawModes[attr.key]);
        const lines = getLines(attr.valuesText);
        const parsedColors = isColor ? getParsedColors(attr.valuesText) : [];
        const currentTyped = activeInput[attr.key] ?? "";
        const autoDetectedHex = hexForColorName(currentTyped) ?? activeHex[attr.key] ?? "#d4af37";

        return (
          <div
            key={attr.key}
            className="border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 bg-white dark:bg-slate-900 space-y-4 shadow-2xs"
          >
            {/* Top row: Name, Type, Remove */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="relative flex-1">
                  <input
                    className={`${inputClass} !py-2 !text-xs font-semibold`}
                    placeholder="Option name (e.g. Color, Size)"
                    value={attr.name}
                    onChange={(e) => onUpdate(attr.key, { name: e.target.value })}
                  />
                </div>
                <div className="w-full sm:w-36">
                  <NativeSelect
                    className={`${inputClass} !py-2 !text-xs font-semibold`}
                    value={attr.type}
                    onChange={(e) => onUpdate(attr.key, { type: e.target.value as ProductAttributeType })}
                  >
                    <option value="color">🎨 Color</option>
                    <option value="text">🏷️ Text / Size</option>
                    <option value="image">🖼️ Image / Style</option>
                  </NativeSelect>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleRawMode(attr.key)}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline cursor-pointer"
                >
                  {isRaw ? "Visual view" : "Bulk text view"}
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(attr.key)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 dark:text-rose-400 cursor-pointer p-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                  title="Remove this attribute"
                >
                  <TrashIcon className="w-4 h-4" />
                  <span className="sm:hidden">Remove</span>
                </button>
              </div>
            </div>

            {/* Quick Suggestions for Option Name if not typed */}
            {!attr.name && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-slate-400 font-medium">Suggestions:</span>
                {COMMON_NAMES.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => {
                      const nextType: ProductAttributeType = suggestion.toLowerCase() === "color" ? "color" : "text";
                      onUpdate(attr.key, { name: suggestion, type: nextType });
                    }}
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                  >
                    + {suggestion}
                  </button>
                ))}
              </div>
            )}

            {/* VALUE BUILDER: RAW MODE OR VISUAL MODE */}
            {isRaw ? (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Values (one per line):
                </label>
                <textarea
                  className={`${inputClass} font-mono text-xs`}
                  rows={4}
                  placeholder={isColor ? "Golden|#d4af37\nSilver|#c0c0c0\nBlack|#000000" : "S\nM\nL\nXL"}
                  value={attr.valuesText}
                  onChange={(e) => onUpdate(attr.key, { valuesText: e.target.value })}
                />
              </div>
            ) : isColor ? (
              /* COLOR VISUAL BUILDER */
              <div className="space-y-3">
                {/* Visual Swatch Chips List */}
                {parsedColors.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {parsedColors.map((item, idx) => (
                      <div
                        key={idx}
                        className="inline-flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shadow-2xs group hover:border-slate-400 transition-all"
                      >
                        {/* Interactive Color Swatch Picker */}
                        <label
                          className="relative w-5 h-5 rounded-full border border-black/[0.15] shadow-2xs cursor-pointer shrink-0 overflow-hidden block"
                          style={{ backgroundColor: item.hex }}
                          title="Click to change color shade"
                        >
                          <input
                            type="color"
                            value={item.hex.length === 7 ? item.hex : "#000000"}
                            onChange={(e) => updateColorHex(attr.key, idx, e.target.value)}
                            className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                          />
                        </label>

                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {item.label}
                        </span>

                        <span className="text-[10px] font-mono text-slate-400 uppercase">
                          {item.hex}
                        </span>

                        <button
                          type="button"
                          onClick={() => removeValueAt(attr.key, idx)}
                          className="text-slate-400 hover:text-rose-600 transition-colors cursor-pointer p-0.5 rounded-full"
                          title={`Remove ${item.label}`}
                        >
                          <XMarkIcon className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-amber-600 dark:text-amber-400 italic">
                    No colors added yet. Type a color name below or click a quick preset.
                  </p>
                )}

                {/* Add New Color Row */}
                <div className="flex items-center gap-2 pt-1 max-w-md">
                  <div className="relative flex items-center">
                    <label
                      className="w-8 h-8 rounded-xl border border-black/[0.15] shadow-2xs cursor-pointer shrink-0 overflow-hidden flex items-center justify-center transition-transform hover:scale-105"
                      style={{ backgroundColor: autoDetectedHex }}
                      title="Pick exact custom hex color"
                    >
                      <input
                        type="color"
                        value={autoDetectedHex.length === 7 ? autoDetectedHex : "#d4af37"}
                        onChange={(e) => {
                          setActiveHex((prev) => ({ ...prev, [attr.key]: e.target.value }));
                        }}
                        className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                      />
                    </label>
                  </div>

                  <input
                    className={`${inputClass} !py-2 !text-xs flex-1`}
                    placeholder="Type color name (e.g. Golden, Rose Gold, Navy)"
                    value={currentTyped}
                    onChange={(e) => setActiveInput((prev) => ({ ...prev, [attr.key]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addColorValue(attr.key, currentTyped, activeHex[attr.key]);
                      }
                    }}
                  />

                  <button
                    type="button"
                    onClick={() => addColorValue(attr.key, currentTyped, activeHex[attr.key])}
                    className="px-3.5 py-2 text-xs font-bold rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:bg-slate-800 transition-colors shadow-2xs shrink-0 cursor-pointer"
                  >
                    + Add
                  </button>
                </div>

                {/* Quick Color Presets */}
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  <span className="text-[11px] font-semibold text-slate-400">Quick add:</span>
                  {COLOR_PRESETS.map((p) => {
                    const alreadyHas = parsedColors.some(
                      (c) => c.label.toLowerCase() === p.name.toLowerCase()
                    );
                    if (alreadyHas) return null;
                    return (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => addColorValue(attr.key, p.name, p.hex)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700/80 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-black/10 shrink-0"
                          style={{ backgroundColor: p.hex }}
                        />
                        <span>{p.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* SIZE / TEXT VISUAL BUILDER */
              <div className="space-y-3">
                {/* Visual Pill Chips */}
                {lines.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {lines.map((val, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 shadow-2xs group"
                      >
                        <span>{val}</span>
                        <button
                          type="button"
                          onClick={() => removeValueAt(attr.key, idx)}
                          className="text-slate-400 hover:text-rose-600 transition-colors cursor-pointer p-0.5 rounded-full"
                          title={`Remove ${val}`}
                        >
                          <XMarkIcon className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-amber-600 dark:text-amber-400 italic">
                    No values added yet. Type below or pick a preset.
                  </p>
                )}

                {/* Add New Size / Text Value */}
                <div className="flex items-center gap-2 pt-1 max-w-sm">
                  <input
                    className={`${inputClass} !py-2 !text-xs flex-1`}
                    placeholder={`Add ${attr.name || "value"} (e.g. S, M, XL, Cotton)`}
                    value={currentTyped}
                    onChange={(e) => setActiveInput((prev) => ({ ...prev, [attr.key]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addTextValue(attr.key, currentTyped);
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => addTextValue(attr.key, currentTyped)}
                    className="px-3.5 py-2 text-xs font-bold rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:bg-slate-800 transition-colors shadow-2xs shrink-0 cursor-pointer"
                  >
                    + Add
                  </button>
                </div>

                {/* Quick Presets for Sizes */}
                {attr.name.toLowerCase().includes("size") && (
                  <div className="flex items-center gap-2 flex-wrap pt-0.5">
                    <span className="text-[11px] font-semibold text-slate-400">Quick presets:</span>
                    <button
                      type="button"
                      onClick={() => addPresetValues(attr.key, SIZE_PRESETS_STANDARD)}
                      className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 border border-slate-200 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                    >
                      + S, M, L, XL
                    </button>
                    <button
                      type="button"
                      onClick={() => addPresetValues(attr.key, SIZE_PRESETS_FULL)}
                      className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 border border-slate-200 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                    >
                      + XS to 3XL
                    </button>
                    <button
                      type="button"
                      onClick={() => addPresetValues(attr.key, SIZE_PRESETS_SHOES)}
                      className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 border border-slate-200 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                    >
                      + Shoes (38-43)
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
