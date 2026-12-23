"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import ButtonPrimary from "@/shared/Button/ButtonPrimary";
import { createStore, type StoreFormInput } from "./actions";
import { slugify } from "@/lib/utils/slugify";
import { buildTenantUrl, buildTenantAdminUrl } from "@/lib/platform/tenant-url";
import Link from "next/link";
import type { StoreStatus } from "@/types/store";

import AdminThemeSelector from "@/components/admin/AdminThemeSelector";
import CustomSelect from "@/components/admin/CustomSelect";
import { COUNTRY_OPTIONS, CURRENCY_OPTIONS, TIMEZONE_OPTIONS } from "@/lib/constants/location-options";

const CURRENCY_SELECT_OPTIONS = CURRENCY_OPTIONS.map((c) => ({
  value: c.code,
  label: `${c.code} (${c.symbol}) — ${c.name}`,
}));

const COUNTRY_SELECT_OPTIONS = COUNTRY_OPTIONS.map((c) => ({
  value: c.name,
  label: `${c.flag} ${c.name}`,
}));

const TIMEZONE_SELECT_OPTIONS = TIMEZONE_OPTIONS.map((t) => ({
  value: t.value,
  label: t.label,
}));

const STATUS_SELECT_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "suspended", label: "Suspended" },
];

const STEPS = ["Store Details", "Owner Account", "Review & Create"] as const;

const inputClass =
  "w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent";
const labelClass = "block text-sm font-medium mb-1";
const cardClass =
  "bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 space-y-4";

/** Create-only, multi-step version of store provisioning - StoreForm.tsx keeps handling
 * edit mode unchanged. Reuses the same createStore() action, slugify() convention, and
 * error/loading/credential-reveal patterns already established there. */
const StoreCreationWizard: React.FC<{ platformBaseUrl: string }> = ({ platformBaseUrl }) => {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [credentials, setCredentials] = useState<{ adminEmail: string } | null>(null);

  const [name, setName] = useState("");
  const [brandName, setBrandName] = useState("");
  const [slug, setSlug] = useState("");
  const [currency, setCurrency] = useState("PKR");
  const [country, setCountry] = useState("Pakistan");
  const [timezone, setTimezone] = useState("Asia/Karachi");
  const [status, setStatus] = useState<StoreStatus>("active");
  const [adminTheme, setAdminTheme] = useState("indigo");
  const [storefrontLayout, setStorefrontLayout] = useState<"standard" | "fashion">("standard");
  const [storeMode, setStoreMode] = useState<"ecommerce" | "catalogue">("ecommerce");

  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const storefrontUrl = slug ? buildTenantUrl(platformBaseUrl, slug) : "";
  const adminUrl = slug ? buildTenantAdminUrl(platformBaseUrl, slug) : "";

  function validateStep(currentStep: number): string | null {
    if (currentStep === 0) {
      if (!name.trim()) return "Store name is required.";
      if (!slug.trim()) return "Slug couldn't be generated from the store name.";
    }
    if (currentStep === 1) {
      if (!ownerName.trim()) return "Owner name is required.";
      if (!email.trim()) return "Owner email is required.";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return "Enter a valid owner email.";
    }
    return null;
  }

  function goNext() {
    const validationError = validateStep(step);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  function goBack() {
    setError(null);
    setStep((s) => Math.max(s - 1, 0));
  }

  async function handleCreate() {
    const validationError = validateStep(0) || validateStep(1);
    if (validationError) {
      setError(validationError);
      return;
    }
    const payload: StoreFormInput = {
      name: name.trim(),
      brandName: brandName.trim() || undefined,
      slug: slug.trim(),
      email: email.trim(),
      ownerName: ownerName.trim(),
      phone: phone.trim() || undefined,
      country: country.trim() || undefined,
      currency: currency.trim() || undefined,
      timezone: timezone.trim() || undefined,
      status,
      adminTheme,
      storefrontLayout,
      storeMode,
    };
    setSubmitting(true);
    setError(null);
    try {
      const result = await createStore(payload);
      if (result?.success) {
        setCredentials(result);
      } else {
        const errMsg = result?.error?.message || "Store creation failed. Please try again.";
        const errCode = result?.error?.code ? ` (${result.error.code})` : "";
        const trace = result?.error?.traceId ? `, trace ${result.error.traceId}` : "";
        setError(`${errMsg}${errCode}${trace}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  if (credentials) {
    return (
      <div className={cardClass}>
        <div className="flex items-center gap-2 text-emerald-600">
          <span className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse" />
          <h2 className="text-lg font-bold">Store Provisioned Successfully</h2>
        </div>
        <p className="text-sm text-neutral-500">
          Your new tenant store is created. A secure password-setup link is being emailed to the owner in the
          background - they set their own password by following it. No password is ever shown here; if it doesn&apos;t
          arrive, use &quot;Resend welcome email&quot; from the store&apos;s page.
        </p>
        <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 space-y-3 text-sm">
          <div>
            <span className="font-semibold text-neutral-600 dark:text-neutral-400">Admin Email: </span>
            <span className="font-mono text-neutral-900 dark:text-white font-medium">{credentials.adminEmail}</span>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
          <h3 className="text-xs font-bold uppercase tracking-wider font-mono text-neutral-500">Tenant Access URLs</h3>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center justify-between p-3 rounded-xl bg-primary-50/50 dark:bg-primary-950/20 border border-primary-100 dark:border-primary-900/30">
            <div>
              <span className="text-xs font-bold text-primary-900 dark:text-primary-200 block">Public Storefront</span>
              <span className="text-xs font-mono text-neutral-600 dark:text-neutral-400">{storefrontUrl}</span>
            </div>
            <a
              href={storefrontUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-1.5 rounded-lg bg-primary-6000 text-white font-bold text-xs hover:bg-primary-700 transition-colors inline-flex items-center justify-center gap-1"
            >
              Open Storefront ↗
            </a>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center justify-between p-3 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/30">
            <div>
              <span className="text-xs font-bold text-indigo-900 dark:text-indigo-200 block">Store Admin Dashboard</span>
              <span className="text-xs font-mono text-neutral-600 dark:text-neutral-400">{adminUrl}</span>
            </div>
            <a
              href={adminUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white font-bold text-xs hover:bg-indigo-700 transition-colors inline-flex items-center justify-center gap-1"
            >
              Open Store Admin ↗
            </a>
          </div>
        </div>

        <div className="pt-2">
          <ButtonPrimary onClick={() => router.push("/superadmin/stores" as any)}>Back to Store Directory</ButtonPrimary>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <ol className="flex items-center gap-2 text-sm">
        {STEPS.map((label, i) => (
          <li key={label} className={`flex items-center gap-2 ${i === step ? "font-semibold" : "text-neutral-500"}`}>
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${
                i === step
                  ? "bg-primary-6000 text-white"
                  : i < step
                    ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                    : "bg-neutral-100 dark:bg-neutral-800"
              }`}
            >
              {i + 1}
            </span>
            {label}
            {i < STEPS.length - 1 && <span className="text-neutral-300 dark:text-neutral-700">→</span>}
          </li>
        ))}
      </ol>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>}

      {step === 0 && (
        <div className={cardClass}>
          <div>
            <label className={labelClass}>Store name</label>
            <input
              className={inputClass}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setSlug(slugify(e.target.value));
              }}
              required
            />
            {slug && (
              <div className="mt-2 p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 space-y-1 text-xs font-mono">
                <div>
                  <span className="text-neutral-500">Public Storefront: </span>
                  <span className="font-semibold text-primary-6000">{storefrontUrl}</span>
                </div>
                <div>
                  <span className="text-neutral-500">Store Admin: </span>
                  <span className="font-semibold text-indigo-600">{adminUrl}</span>
                </div>
              </div>
            )}
          </div>
          <div>
            <label className={labelClass}>Brand name (optional)</label>
            <input className={inputClass} value={brandName} onChange={(e) => setBrandName(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Currency</label>
              <CustomSelect value={currency} onChange={setCurrency} options={CURRENCY_SELECT_OPTIONS} />
            </div>
            <div>
              <label className={labelClass}>Country</label>
              <CustomSelect value={country} onChange={setCountry} options={COUNTRY_SELECT_OPTIONS} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Timezone</label>
              <CustomSelect value={timezone} onChange={setTimezone} options={TIMEZONE_SELECT_OPTIONS} />
            </div>
          </div>
          <div>
            <label className={labelClass}>Status</label>
            <CustomSelect value={status} onChange={(val) => setStatus(val as StoreStatus)} options={STATUS_SELECT_OPTIONS} />
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className={labelClass}>Website type</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-1">
              {(
                [
                  { key: "ecommerce", title: "Online store", desc: "Customers add to cart, check out and place orders. Orders, payments, delivery and finance in the admin panel." },
                  { key: "catalogue", title: "Catalogue website", desc: "Show products only - no cart or checkout. Visitors ask by WhatsApp, call or message. For machinery, wholesale, services." },
                ] as const
              ).map((o) => (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => setStoreMode(o.key)}
                  aria-pressed={storeMode === o.key}
                  className={`text-left p-3 rounded-xl border transition-all ${
                    storeMode === o.key
                      ? "border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50/60 dark:bg-indigo-950/30"
                      : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
                  }`}
                >
                  <span className="block text-sm font-semibold">{o.title}</span>
                  <span className="block text-xs text-neutral-500 mt-1">{o.desc}</span>
                </button>
              ))}
            </div>
            <p className="text-xs text-neutral-500 mt-1.5">
              Can be changed later on the store&apos;s page. A catalogue website gets its own homepage and the admin panel hides orders, payments and delivery.
            </p>
          </div>

          {storeMode === "ecommerce" && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className={labelClass}>Storefront homepage</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-1">
              {(
                [
                  { key: "standard", title: "Standard", desc: "Sliders for sale, best sellers, new arrivals, blog and more. Good for any shop." },
                  { key: "fashion", title: "Fashion / Editorial", desc: "Big pictures: collection tiles, large banners and tall model-photo product grid. For clothing and fabric brands." },
                ] as const
              ).map((o) => (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => setStorefrontLayout(o.key)}
                  className={`text-left p-3 rounded-xl border transition-all ${
                    storefrontLayout === o.key
                      ? "border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50/60 dark:bg-indigo-950/30"
                      : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
                  }`}
                >
                  <span className="block text-sm font-semibold">{o.title}</span>
                  <span className="block text-xs text-neutral-500 mt-1">{o.desc}</span>
                </button>
              ))}
            </div>
            <p className="text-xs text-neutral-500 mt-1.5">
              Header, footer and colours are the same in both. The merchant can change any section later in Appearance → Customize.
            </p>
          </div>
          )}

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <AdminThemeSelector selectedTheme={adminTheme} onSelect={setAdminTheme} />
          </div>

          <p className="text-xs text-neutral-500">
            Every new store is automatically set up with the selected Admin theme, default storefront layout, and demo products.
          </p>
        </div>
      )}

      {step === 1 && (
        <div className={cardClass}>
          <div>
            <label className={labelClass}>Owner name</label>
            <input className={inputClass} value={ownerName} onChange={(e) => setOwnerName(e.target.value)} required />
          </div>
          <div>
            <label className={labelClass}>Owner email (used to create the store&apos;s admin login)</label>
            <input
              type="email"
              className={inputClass}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div>
            <label className={labelClass}>Phone</label>
            <input className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        </div>
      )}

      {step === 2 && (
        <div className={cardClass}>
          <h2 className="text-lg font-semibold">Review</h2>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <span className="block text-neutral-500">Store name</span>
              {name || "—"}
            </div>
            <div>
              <span className="block text-neutral-500">Brand name</span>
              {brandName || name || "—"}
            </div>
            <div className="col-span-2">
              <span className="block text-neutral-500">Public Storefront URL</span>
              <span className="font-mono text-xs font-bold text-primary-6000">{storefrontUrl || "—"}</span>
            </div>
            <div className="col-span-2">
              <span className="block text-neutral-500">Store Admin URL</span>
              <span className="font-mono text-xs font-bold text-indigo-600">{adminUrl || "—"}</span>
            </div>
            <div>
              <span className="block text-neutral-500">Status</span>
              {status}
            </div>
            <div>
              <span className="block text-neutral-500">Theme</span>
              Default Theme (with demo homepage/products)
            </div>
            <div>
              <span className="block text-neutral-500">Currency</span>
              {currency || "—"}
            </div>
            <div>
              <span className="block text-neutral-500">Country</span>
              {country || "—"}
            </div>
            <div>
              <span className="block text-neutral-500">Owner</span>
              {ownerName || "—"}
            </div>
            <div>
              <span className="block text-neutral-500">Owner email</span>
              {email || "—"}
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={goBack}
          disabled={step === 0 || submitting}
          className="px-4 py-2 rounded-full border border-neutral-300 dark:border-neutral-700 text-sm font-medium disabled:opacity-50"
        >
          Back
        </button>
        {step < STEPS.length - 1 ? (
          <ButtonPrimary type="button" onClick={goNext}>
            Next
          </ButtonPrimary>
        ) : (
          <ButtonPrimary type="button" onClick={handleCreate} loading={submitting}>
            Create store
          </ButtonPrimary>
        )}
      </div>
    </div>
  );
};

export default StoreCreationWizard;
