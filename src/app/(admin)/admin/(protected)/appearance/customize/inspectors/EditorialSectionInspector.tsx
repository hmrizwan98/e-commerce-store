"use client";

import NativeSelect from "@/components/ui/NativeSelect";
import React, { useState } from "react";
import ImageUploader from "@/components/admin/ImageUploader";
import TileListEditor from "@/components/admin/TileListEditor";
import type { PickerOption } from "@/app/(admin)/admin/(protected)/homepage/HomepageSections";
import type { HomepageSection, HomepageSectionConfig, HomepageTile } from "@/types/homepage-section";

/**
 * Inspector for the image-led sections: imageBanner, imageTiles, productGrid.
 * Every section has a "Layout" choice so the merchant can switch looks without retyping content.
 */
export interface EditorialSectionInspectorProps {
  section: HomepageSection;
  onChange: (patch: Partial<HomepageSection>) => void;
  productOptions?: PickerOption[];
}

const inputClass =
  "w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/20";
const labelClass = "block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1";

function LayoutPicker({
  value,
  options,
  onPick,
}: {
  value: string;
  options: { value: string; label: string; hint: string }[];
  onPick: (v: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onPick(o.value)}
          className={`text-left p-2.5 rounded-xl border text-xs transition-all ${
            value === o.value
              ? "border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200"
              : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
          }`}
        >
          <span className="block font-bold">{o.label}</span>
          <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">{o.hint}</span>
        </button>
      ))}
    </div>
  );
}

function TextField({ label, value, placeholder, onChange }: { label: string; value?: string; placeholder?: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className={labelClass}>{label}</label>
      <input type="text" className={inputClass} value={value ?? ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export default function EditorialSectionInspector({ section, onChange, productOptions = [] }: EditorialSectionInspectorProps) {
  const config = section.config ?? {};
  const [productSearch, setProductSearch] = useState("");
  const setConfig = (patch: Partial<HomepageSectionConfig>) => onChange({ config: { ...config, ...patch } });

  const headingFields = (
    <>
      <TextField
        label="Heading"
        value={config.heading}
        placeholder="e.g. Winter Edit"
        onChange={(v) => {
          setConfig({ heading: v });
        }}
      />
      <TextField label="Sub-heading (optional)" value={config.subHeading} onChange={(v) => setConfig({ subHeading: v })} />
    </>
  );

  if (section.type === "imageBanner") {
    const layout = config.layout ?? "full";
    const isSplit = layout === "split-left" || layout === "split-right";
    return (
      <div className="space-y-5">
        <Header title="Image Banner" hint="One big picture with heading and button. Best with a wide, high-quality photo." />
        <div>
          <label className={labelClass}>Layout</label>
          <LayoutPicker
            value={layout}
            onPick={(v) => setConfig({ layout: v })}
            options={[
              { value: "full", label: "Full width", hint: "Edge-to-edge picture, text on it" },
              { value: "split-left", label: "Picture left", hint: "Picture + text side by side" },
              { value: "split-right", label: "Picture right", hint: "Text + picture side by side" },
              { value: "boxed", label: "Boxed", hint: "Rounded picture inside page width" },
            ]}
          />
        </div>
        <div>
          <ImageUploader
            value={config.imageUrl ? [config.imageUrl] : []}
            onChange={(urls) => setConfig({ imageUrl: urls[0] || "" })}
            imageType="banner"
            multiple={false}
            label="Picture (desktop)"
          />
          <p className="text-[11px] text-slate-500 mt-1">Tip: landscape 1920×1080 or larger for full width.</p>
        </div>
        <div>
          <ImageUploader
            value={config.imageMobileUrl ? [config.imageMobileUrl] : []}
            onChange={(urls) => setConfig({ imageMobileUrl: urls[0] || "" })}
            imageType="banner"
            multiple={false}
            label="Phone picture (optional, portrait)"
          />
        </div>
        {!isSplit && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Height</label>
              <NativeSelect size="sm" className={inputClass} value={config.height ?? "large"} onChange={(e) => setConfig({ height: e.target.value as HomepageSectionConfig["height"] })}>
                <option value="medium">Medium</option>
                <option value="large">Large</option>
                <option value="screen">Full screen</option>
              </NativeSelect>
            </div>
            <div>
              <label className={labelClass}>Text position</label>
              <NativeSelect size="sm" className={inputClass} value={config.textPosition ?? "bottom-left"} onChange={(e) => setConfig({ textPosition: e.target.value as HomepageSectionConfig["textPosition"] })}>
                <option value="bottom-left">Bottom left</option>
                <option value="bottom-center">Bottom center</option>
                <option value="center">Center</option>
              </NativeSelect>
            </div>
          </div>
        )}
        <TextField label="Small top text (optional)" value={config.badgeText} placeholder="e.g. NEW COLLECTION" onChange={(v) => setConfig({ badgeText: v })} />
        {headingFields}
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Button text" value={config.buttonText} placeholder="Shop now" onChange={(v) => setConfig({ buttonText: v })} />
          <TextField label="Button link" value={config.buttonHref} placeholder="/collection" onChange={(v) => setConfig({ buttonHref: v })} />
          <TextField label="2nd button text" value={config.secondaryButtonText} onChange={(v) => setConfig({ secondaryButtonText: v })} />
          <TextField label="2nd button link" value={config.secondaryButtonHref} onChange={(v) => setConfig({ secondaryButtonHref: v })} />
        </div>
      </div>
    );
  }

  if (section.type === "imageTiles") {
    const layout = config.layout ?? "grid";
    return (
      <div className="space-y-5">
        <Header title="Image Tiles" hint="Big picture tiles linking to collections or categories. Tiles without a picture are hidden." />
        <div>
          <label className={labelClass}>Layout</label>
          <LayoutPicker
            value={layout}
            onPick={(v) => setConfig({ layout: v })}
            options={[
              { value: "grid", label: "Grid", hint: "Equal tiles in rows" },
              { value: "mosaic", label: "Mosaic", hint: "First tile big, others small (3 or 5 tiles)" },
              { value: "carousel", label: "Swipe row", hint: "One row that scrolls sideways" },
            ]}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          {layout !== "mosaic" && (
            <div>
              <label className={labelClass}>{layout === "carousel" ? "Tiles visible (desktop)" : "Columns (desktop)"}</label>
              <NativeSelect size="sm" className={inputClass} value={String(config.columns ?? "")} onChange={(e) => setConfig({ columns: e.target.value ? Number(e.target.value) : undefined })}>
                <option value="">Auto</option>
                {(layout === "carousel" ? [2, 3, 4, 5] : [2, 3, 4, 5, 6]).map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </NativeSelect>
            </div>
          )}
          <div>
            <label className={labelClass}>Picture shape</label>
            <NativeSelect size="sm" className={inputClass} value={config.aspect ?? "portrait"} onChange={(e) => setConfig({ aspect: e.target.value as HomepageSectionConfig["aspect"] })}>
              <option value="portrait">Tall (2:3)</option>
              <option value="square">Square</option>
              <option value="landscape">Wide (4:3)</option>
            </NativeSelect>
          </div>
          {layout !== "mosaic" && (
            <div>
              <label className={labelClass}>Title position</label>
              <NativeSelect size="sm" className={inputClass} value={config.labelStyle ?? "below"} onChange={(e) => setConfig({ labelStyle: e.target.value as HomepageSectionConfig["labelStyle"] })}>
                <option value="below">Under the picture</option>
                <option value="overlay">On the picture</option>
                <option value="pill">Small tag on the picture</option>
              </NativeSelect>
            </div>
          )}
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
          <input type="checkbox" checked={config.fullWidth === true} onChange={(e) => setConfig({ fullWidth: e.target.checked })} className="w-4 h-4 rounded" />
          Stretch edge to edge
        </label>
        <div>
          <label className={labelClass}>Title style</label>
          <NativeSelect size="sm" className={inputClass} value={config.headingAlign ?? "center"} onChange={(e) => setConfig({ headingAlign: e.target.value as HomepageSectionConfig["headingAlign"] })}>
            <option value="center">Centred, large</option>
            <option value="left">Left, small capitals (fashion)</option>
          </NativeSelect>
        </div>
        {headingFields}
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
          <label className={labelClass}>Tiles</label>
          <TileListEditor
            items={config.items ?? []}
            onChange={(items: HomepageTile[]) => setConfig({ items })}
            imageType="homepage"
            showSubtitle
            showButtonConfig
            maxItems={8}
          />
        </div>
      </div>
    );
  }

  // productGrid
  const mode = config.mode ?? "auto";
  const selected = config.productIds ?? [];
  const filtered = productOptions.filter((p) => p.name.toLowerCase().includes(productSearch.toLowerCase()));
  return (
    <div className="space-y-5">
      <Header title="Product Grid (Large Pictures)" hint="Products in a grid with tall pictures. Uses your product card style; the second photo shows on hover." />
      <div>
        <label className={labelClass}>Layout</label>
        <LayoutPicker
          value={config.layout === "carousel" ? "carousel" : "grid"}
          onPick={(v) => setConfig({ layout: v })}
          options={[
            { value: "grid", label: "Grid", hint: "Rows of products" },
            { value: "carousel", label: "Swipe row", hint: "One row with arrows" },
          ]}
        />
      </div>
      <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
        <input type="checkbox" checked={config.fullWidth === true} onChange={(e) => setConfig({ fullWidth: e.target.checked })} className="w-4 h-4 rounded" />
        Stretch edge to edge
      </label>
        <div>
          <label className={labelClass}>Title style</label>
          <NativeSelect size="sm" className={inputClass} value={config.headingAlign ?? "center"} onChange={(e) => setConfig({ headingAlign: e.target.value as HomepageSectionConfig["headingAlign"] })}>
            <option value="center">Centred, large</option>
            <option value="left">Left, small capitals (fashion)</option>
          </NativeSelect>
        </div>
      {headingFields}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>{config.layout === "carousel" ? "Products visible (desktop)" : "Columns (desktop)"}</label>
          <NativeSelect size="sm" className={inputClass} value={String(config.columns ?? 4)} onChange={(e) => setConfig({ columns: Number(e.target.value) })}>
            <option value="2">2 (biggest pictures)</option>
            <option value="3">3</option>
            <option value="4">4</option>
            <option value="5">5</option>
          </NativeSelect>
        </div>
        <div>
          <label className={labelClass}>Picture shape</label>
          <NativeSelect size="sm" className={inputClass} value={config.aspect ?? "portrait"} onChange={(e) => setConfig({ aspect: e.target.value as HomepageSectionConfig["aspect"] })}>
            <option value="portrait">Tall (2:3)</option>
            <option value="square">Square</option>
            <option value="landscape">Wide (4:3)</option>
          </NativeSelect>
        </div>
      </div>
      <div>
        <label className={labelClass}>Products</label>
        <NativeSelect
          size="sm"
          className={inputClass}
          value={mode === "manual" ? "manual" : config.productSource ?? "all"}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "manual") setConfig({ mode: "manual" });
            else setConfig({ mode: "auto", productSource: v as HomepageSectionConfig["productSource"] });
          }}
        >
          <option value="all">All products</option>
          <option value="newArrivals">New arrivals (marked &quot;New&quot;)</option>
          <option value="featured">Featured (marked &quot;Featured&quot;)</option>
          <option value="bestSellers">Best sellers</option>
          <option value="onSale">On sale</option>
          <option value="manual">Pick products myself</option>
        </NativeSelect>
      </div>
      {mode === "manual" && (
        <div className="space-y-2">
          <input type="text" className={inputClass} placeholder="Search products..." value={productSearch} onChange={(e) => setProductSearch(e.target.value)} />
          <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 p-2 space-y-1">
            {filtered.length === 0 ? (
              <p className="text-xs text-slate-400 p-3 text-center">No products found</p>
            ) : (
              filtered.map((p) => (
                <label key={p.id} className="flex items-center gap-2 text-xs py-1 px-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selected.includes(p.id)}
                    onChange={() =>
                      setConfig({ productIds: selected.includes(p.id) ? selected.filter((x) => x !== p.id) : [...selected, p.id] })
                    }
                  />
                  <span className="truncate">{p.name}</span>
                </label>
              ))
            )}
          </div>
          <p className="text-[11px] text-slate-500">{selected.length} selected</p>
        </div>
      )}
      <div>
        <label className={labelClass}>How many products ({config.limit ?? 8})</label>
        <input type="range" min={2} max={24} className="w-full accent-sky-600" value={config.limit ?? 8} onChange={(e) => setConfig({ limit: Number(e.target.value) })} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TextField label="View all button text" value={config.viewAllText} placeholder="View all" onChange={(v) => setConfig({ viewAllText: v })} />
        <TextField label="View all link" value={config.viewAllHref} placeholder="/collection" onChange={(v) => setConfig({ viewAllHref: v })} />
      </div>
    </div>
  );
}

function Header({ title, hint }: { title: string; hint: string }) {
  return (
    <div>
      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">{title}</h3>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{hint}</p>
    </div>
  );
}
