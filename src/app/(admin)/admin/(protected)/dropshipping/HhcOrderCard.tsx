"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ExclamationTriangleIcon, TruckIcon } from "@heroicons/react/24/outline";
import type { HhcOrderView, HhcFulfilment } from "@/lib/integrations/hhc/hhc-orders";
import type { HhcBusinessProfile, HhcCheckoutPreview, HhcCity } from "@/lib/integrations/hhc/hhc-data";
import {
  getHhcOrderOptionsAction,
  previewHhcOrderAction,
  refreshHhcOrderAction,
  resolveUncertainHhcSendAction,
  sendOrderToHhcAction,
} from "./actions";

const box = "bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 shadow-xs space-y-4 text-sm";
const input = "w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent";
const lbl = "block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1";
const rs = (n: number) => `Rs.${Math.round(n).toLocaleString()}`;

function SentView({ orderId, f }: { orderId: string; f: HhcFulfilment }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const h = f.hhc;
  async function refresh() {
    setBusy(true);
    try {
      const r = await refreshHhcOrderAction(orderId);
      if (!r.success) return toast.error(r.error);
      toast.success("HHC status updated");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <p>
        Sent to HHC - order <strong>#{f.hhcOrderId}</strong>
        {f.sentAt ? ` on ${new Date(f.sentAt).toLocaleString()}` : ""}
      </p>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
        <dt className="text-slate-500">HHC status</dt>
        <dd>{h?.orderStatus || "-"}</dd>
        <dt className="text-slate-500">Shipment</dt>
        <dd>{h?.shipmentStatus || "-"}</dd>
        <dt className="text-slate-500">Courier / tracking</dt>
        <dd>{h?.trackingNo ? `${h.courier} ${h.trackingNo}` : "Not booked yet"}</dd>
        <dt className="text-slate-500">Customer pays</dt>
        <dd>{f.paymentMethod === "cod" ? rs(f.sellPrice ?? 0) : "Advance payment"}</dd>
        {h?.total !== undefined && (
          <>
            <dt className="text-slate-500">HHC charges you</dt>
            <dd>{rs(h.total)}</dd>
          </>
        )}
        {h?.profit !== undefined && (
          <>
            <dt className="text-slate-500">Your profit (HHC)</dt>
            <dd className="font-semibold">{rs(h.profit)}</dd>
          </>
        )}
      </dl>
      {h?.latestNote && <p className="text-slate-500">Latest: {h.latestNote}</p>}
      {f.attention && (
        <p className="flex gap-2 text-amber-700">
          <ExclamationTriangleIcon className="w-5 h-5 shrink-0" />
          HHC says &quot;{f.attention}&quot;. This isn&apos;t applied automatically - update the order yourself (cancel / return) after checking with HHC.
        </p>
      )}
      {f.mixed ? (
        <p className="text-xs text-amber-700">
          This order also has your own products, shipped separately by you. The status and tracking above are for the HHC parcel only - update the
          order status (and payment) yourself when both parcels are delivered.
        </p>
      ) : (
        <p className="text-xs text-slate-500">The order status moves forward automatically as HHC processes, ships and delivers it.</p>
      )}
      {f.rcpDecision && <p className="text-amber-700">Failed delivery - you chose {f.rcpDecision.decision === "reattempt" ? "re-attempt" : "return"}.</p>}
      <button type="button" disabled={busy} onClick={refresh} className="px-4 py-2 rounded-full border border-slate-300 dark:border-slate-700 disabled:opacity-50">
        {busy ? "Checking…" : "Refresh HHC status"}
      </button>
    </div>
  );
}

function UnknownView({ orderId, f }: { orderId: string; f: HhcFulfilment }) {
  const router = useRouter();
  const [hhcId, setHhcId] = useState("");
  const [busy, setBusy] = useState(false);
  async function resolve(kind: "found" | "not_sent") {
    if (kind === "not_sent" && !confirm("You checked \"My Orders\" in HHC and this order is NOT there?")) return;
    setBusy(true);
    try {
      const r = await resolveUncertainHhcSendAction(orderId, kind === "found" ? { kind, hhcOrderId: Number(hhcId) } : { kind });
      if (!r.success) return toast.error(r.error);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <p className="flex gap-2 text-amber-700">
        <ExclamationTriangleIcon className="w-5 h-5 shrink-0" />
        We couldn&apos;t confirm whether HHC received this order ({f.error}). To avoid a duplicate parcel, check &quot;My Orders&quot; in your HHC account first.
      </p>
      <div className="flex gap-2">
        <input className={input} inputMode="numeric" placeholder="HHC order number" value={hhcId} onChange={(e) => setHhcId(e.target.value.replace(/\D/g, ""))} />
        <button type="button" disabled={busy || !hhcId} onClick={() => resolve("found")} className="px-4 py-2 rounded-full bg-primary-600 text-white whitespace-nowrap disabled:opacity-50">
          It&apos;s there - link it
        </button>
      </div>
      <button type="button" disabled={busy} onClick={() => resolve("not_sent")} className="px-4 py-2 rounded-full border border-slate-300 dark:border-slate-700 disabled:opacity-50">
        It&apos;s not there - I&apos;ll send again
      </button>
    </div>
  );
}

function SendForm({ view }: { view: HhcOrderView }) {
  const router = useRouter();
  const [fullName, setFullName] = useState(view.defaults.fullName);
  const [phone, setPhone] = useState(view.defaults.phone);
  const [address, setAddress] = useState(view.defaults.address);
  const [sellPrice, setSellPrice] = useState(String(view.defaults.sellPrice));
  const [paymentMethod, setPaymentMethod] = useState<"cod" | "ap">(view.defaults.paymentMethod);
  const [shipmentType, setShipmentType] = useState<1 | 2>(1);
  const [variations, setVariations] = useState<Record<number, number>>(
    Object.fromEntries(view.items.filter((i) => i.selectedVariationId).map((i) => [i.index, i.selectedVariationId!]))
  );
  const [cities, setCities] = useState<HhcCity[] | null>(null);
  const [cityFilter, setCityFilter] = useState(view.defaults.cityText);
  const [city, setCity] = useState("");
  const [profiles, setProfiles] = useState<HhcBusinessProfile[]>([]);
  const [bpId, setBpId] = useState<number>(0);
  const [preview, setPreview] = useState<(HhcCheckoutPreview & { estimatedProfit: number | null }) | null>(null);
  const [busy, setBusy] = useState<"" | "options" | "preview" | "send">("");
  const [error, setError] = useState<string | null>(null);

  const shownCities = useMemo(() => {
    const f = cityFilter.trim().toLowerCase();
    return (cities ?? []).filter((c) => !f || c.name.toLowerCase().includes(f)).slice(0, 200);
  }, [cities, cityFilter]);

  async function loadOptions(bulky = shipmentType === 2) {
    setBusy("options");
    setError(null);
    try {
      const r = await getHhcOrderOptionsAction(bulky);
      if (!r.success) return setError(r.error);
      setCities(r.cities);
      setProfiles(r.profiles);
      setBpId((cur) => cur || r.profiles.find((p) => p.isDefault)?.id || r.profiles[0]?.id || 0);
    } finally {
      setBusy("");
    }
  }

  const input_ = () => ({
    choices: {
      destinationCity: city,
      cityName: cities?.find((c) => c.id === city)?.name,
      bpId,
      shipmentType,
      paymentMethod,
      sellPrice: Number(sellPrice),
      fullName,
      phone,
      address,
    },
    variations,
  });

  async function runPreview() {
    setBusy("preview");
    setError(null);
    try {
      const r = await previewHhcOrderAction(view.orderId, input_());
      if (!r.success) return setError(r.error);
      setPreview(r.preview);
    } finally {
      setBusy("");
    }
  }

  async function send() {
    if (!confirm("Send this order to HHC now? HHC will pack and ship it to the customer.")) return;
    setBusy("send");
    setError(null);
    try {
      const r = await sendOrderToHhcAction(view.orderId, input_());
      if (!r.success) {
        setError(r.error);
        router.refresh();
        return;
      }
      toast.success(`Sent to HHC - order #${r.fulfilment.hhcOrderId}`);
      router.refresh();
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {view.items.map((i) => (
          <li key={i.index}>
            <p>
              {i.name} × {i.quantity} <span className="text-slate-500">({rs(i.lineTotal)})</span>
            </p>
            {i.options.length > 0 && (
              <select
                className={`${input} mt-1`}
                value={variations[i.index] ?? ""}
                onChange={(e) => setVariations({ ...variations, [i.index]: Number(e.target.value) })}
                aria-label={`HHC option for ${i.name}`}
              >
                <option value="">Choose HHC option…</option>
                {i.options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            )}
          </li>
        ))}
      </ul>
      {view.ownItems.length > 0 && (
        <p className="text-amber-700">
          Not from HHC (ship these yourself, in your own parcel): {view.ownItems.map((o) => `${o.name} × ${o.quantity}`).join(", ")}. Only the HHC items go to HHC, and the
          amount below is only their share - collect the rest (and your delivery fee) with your own parcel. This order&apos;s status won&apos;t move by itself; update it when both
          parcels are delivered.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={lbl}>Customer name</label>
          <input className={input} value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <div>
          <label className={lbl}>Phone</label>
          <input className={input} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
      </div>
      <div>
        <label className={lbl}>Full address (with landmark)</label>
        <textarea className={input} rows={2} value={address} onChange={(e) => setAddress(e.target.value)} />
      </div>

      {!cities ? (
        <button type="button" disabled={busy !== ""} onClick={() => loadOptions()} className="px-4 py-2 rounded-full border border-slate-300 dark:border-slate-700 disabled:opacity-50">
          {busy === "options" ? "Loading…" : "Load HHC cities & business profile"}
        </button>
      ) : (
        <>
          <div>
            <label className={lbl}>City (HHC courier list)</label>
            <input className={`${input} mb-1`} placeholder="Type to filter, e.g. Lahore" value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} />
            <select className={input} value={city} onChange={(e) => setCity(e.target.value)} size={Math.min(6, Math.max(2, shownCities.length))} aria-label="HHC city">
              {shownCities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500 mt-1">Customer wrote: &quot;{view.defaults.cityText}&quot;. Pick the exact town (e.g. Wah Cantt, not Rawalpindi) - a wrong city causes returns.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={lbl}>Business profile</label>
              <select className={input} value={bpId} onChange={(e) => setBpId(Number(e.target.value))}>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.isDefault ? " (default)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={lbl}>Shipment</label>
              <select
                className={input}
                value={shipmentType}
                onChange={(e) => {
                  const t = Number(e.target.value) === 2 ? 2 : 1;
                  setShipmentType(t);
                  setCity("");
                  void loadOptions(t === 2);
                }}
              >
                <option value={1}>Regular</option>
                <option value={2}>Bulky</option>
              </select>
            </div>
            <div>
              <label className={lbl}>Payment</label>
              <select className={input} value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value === "ap" ? "ap" : "cod")}>
                <option value="cod">Cash on delivery</option>
                <option value="ap">Advance payment (you pay HHC)</option>
              </select>
            </div>
            {paymentMethod === "cod" && (
              <div>
                <label className={lbl}>Amount courier collects</label>
                <input className={input} type="number" min={0} value={sellPrice} onChange={(e) => setSellPrice(e.target.value)} />
              </div>
            )}
          </div>

          {preview && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1">
              {preview.total !== null && <p>HHC charges you: <strong>{rs(preview.total)}</strong></p>}
              {preview.estimatedProfit !== null && paymentMethod === "cod" && (
                <p className={preview.estimatedProfit < 0 ? "text-red-600 font-semibold" : "text-green-700 font-semibold"}>
                  Estimated profit: {rs(preview.estimatedProfit)}
                  {preview.estimatedProfit < 0 ? " - HHC will refuse an order sold at a loss" : ""}
                </p>
              )}
              {preview.figures.length > 0 && <p className="text-xs text-slate-500">{preview.figures.map((f) => `${f.label}: ${rs(f.value)}`).join(" · ")}</p>}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy !== "" || !city} onClick={runPreview} className="px-4 py-2 rounded-full border border-slate-300 dark:border-slate-700 disabled:opacity-50">
              {busy === "preview" ? "Checking…" : "Check HHC cost"}
            </button>
            <button type="button" disabled={busy !== "" || !city || !bpId} onClick={send} className="px-5 py-2 rounded-full bg-primary-600 text-white font-semibold disabled:opacity-50">
              {busy === "send" ? "Sending…" : "Send to HHC"}
            </button>
          </div>
          <p className="text-xs text-slate-500">Orders sent before 10 AM on a working day are dispatched the same day. You can cancel only in your HHC account, before 10 AM.</p>
        </>
      )}
      {error && <p className="text-red-600" role="alert">{error}</p>}
    </div>
  );
}

export default function HhcOrderCard({ view }: { view: HhcOrderView }) {
  const f = view.fulfilment;
  return (
    <div className={box}>
      <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
        <TruckIcon className="w-5 h-5" />
        <h2 className="text-base font-extrabold">HHC Dropshipping</h2>
      </div>
      {f?.status === "sent" ? (
        <SentView orderId={view.orderId} f={f} />
      ) : f?.status === "unknown" ? (
        <UnknownView orderId={view.orderId} f={f} />
      ) : f?.status === "sending" ? (
        <p>Sending to HHC… refresh in a minute.</p>
      ) : view.blockedReason ? (
        <p className="text-slate-600 dark:text-slate-400">{view.blockedReason}</p>
      ) : (
        <>
          {f?.status === "failed" && <p className="text-red-600">Last attempt failed: {f.error}</p>}
          <SendForm view={view} />
        </>
      )}
    </div>
  );
}
