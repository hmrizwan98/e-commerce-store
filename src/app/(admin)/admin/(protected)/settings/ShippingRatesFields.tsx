"use client";

import React from "react";
import { EyeIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import type { ShippingSettings } from "@/types/site-settings";
import { describeDeliveryCharge, describeDeliveryTime } from "@/lib/shipping/delivery-text";

/**
 * Settings → Shipping: delivery charge, optional free-delivery amount and delivery time,
 * with a live preview of the exact sentence the product page shows (same helper), so the
 * admin can't be surprised by what customers read or by what checkout charges.
 */
export default function ShippingRatesFields({
  shipping,
  setShipping,
  currencySymbol,
  labelClass,
  inputClass,
}: {
  shipping: ShippingSettings;
  setShipping: (s: ShippingSettings) => void;
  currencySymbol: string;
  labelClass: string;
  inputClass: string;
}) {
  const fmt = (n: number) => `${currencySymbol} ${n.toLocaleString()}`;
  const freeOn = typeof shipping.freeShippingThreshold === "number" && shipping.freeShippingThreshold > 0;
  const num = (v: string) => (v === "" ? undefined : Math.max(0, Number(v)));
  const preview = {
    charge: describeDeliveryCharge(shipping, fmt) ?? "Free delivery",
    time: describeDeliveryTime(shipping),
  };
  const daysInvalid =
    (shipping.estimateDaysMin ?? 0) > 0 && (shipping.estimateDaysMax ?? 0) > 0 && shipping.estimateDaysMax! < shipping.estimateDaysMin!;

  const money = (value: number | undefined, onChange: (v: string) => void, id: string, placeholder?: string) => (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-slate-500">{currencySymbol}</span>
      <input
        id={id}
        type="number"
        min={0}
        inputMode="decimal"
        placeholder={placeholder}
        className={`${inputClass} pl-12`}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="ship-flat" className={labelClass}>Delivery charge per order</label>
          {money(shipping.flatRate, (v) => setShipping({ ...shipping, flatRate: num(v) ?? 0 }), "ship-flat", "0")}
          <p className="mt-1 text-xs text-slate-500">Added at checkout. Set 0 to always deliver for free.</p>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="ship-free" className={`${labelClass} mb-0`}>Free delivery on bigger orders</label>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                className="sr-only peer"
                aria-label="Offer free delivery above an order amount"
                checked={freeOn}
                onChange={(e) =>
                  setShipping({ ...shipping, freeShippingThreshold: e.target.checked ? Math.max(1, shipping.flatRate * 10) || 1000 : undefined })
                }
              />
              <div className="w-9 h-5 bg-slate-200 rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-4 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
            </label>
          </div>
          {freeOn ? (
            <>
              {money(shipping.freeShippingThreshold, (v) => setShipping({ ...shipping, freeShippingThreshold: num(v) }), "ship-free")}
              <p className="mt-1 text-xs text-slate-500">Orders with a subtotal of this amount or more ship free.</p>
            </>
          ) : (
            <p className="text-xs text-slate-500 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 px-3 py-2.5">
              Off - every order pays the delivery charge.
            </p>
          )}
        </div>

        <div>
          <label htmlFor="ship-min" className={labelClass}>Delivery time - from (days)</label>
          <input
            id="ship-min"
            type="number"
            min={0}
            placeholder="e.g. 2"
            className={inputClass}
            value={shipping.estimateDaysMin ?? ""}
            onChange={(e) => setShipping({ ...shipping, estimateDaysMin: num(e.target.value) || undefined })}
          />
        </div>
        <div>
          <label htmlFor="ship-max" className={labelClass}>Delivery time - to (days)</label>
          <input
            id="ship-max"
            type="number"
            min={0}
            placeholder="e.g. 5"
            className={inputClass}
            value={shipping.estimateDaysMax ?? ""}
            onChange={(e) => setShipping({ ...shipping, estimateDaysMax: num(e.target.value) || undefined })}
          />
          <p className="mt-1 text-xs text-slate-500">Leave both empty to hide delivery time.</p>
        </div>
      </div>

      {daysInvalid && (
        <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          <ExclamationTriangleIcon className="w-4 h-4 shrink-0 mt-0.5" />
          <p>&quot;To&quot; days is smaller than &quot;from&quot; days - delivery time will be hidden until fixed.</p>
        </div>
      )}

      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-4 py-3">
        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
          <EyeIcon className="w-4 h-4" /> Customers will see (product page)
        </p>
        <p className="text-sm text-slate-800 dark:text-slate-100">
          <span className="font-semibold">Delivery:</span> {preview.charge}
        </p>
        {preview.time && (
          <p className="text-sm text-slate-800 dark:text-slate-100">
            <span className="font-semibold">Delivery time:</span> {preview.time}
          </p>
        )}
        <p className="mt-1 text-xs text-slate-500">Cart and checkout charge using these same amounts - read it once to catch a typo. Remember to Save.</p>
      </div>
    </div>
  );
}
