import "server-only";
import React from "react";
import { headers } from "next/headers";
import { getCurrentTenant } from "@/lib/tenant/current";
import { IS_ADMIN_HOST_HEADER } from "@/lib/tenant/constants";
import { normalizeHostname } from "@/lib/tenant/hostname";
import { getPlatformBaseUrl } from "@/lib/platform/base-url";
import { getStoreAdminUrl } from "@/lib/platform/tenant-url";
import { getStoreBySlug } from "@/lib/firebase/repositories/stores";
import type { Store } from "@/types/store";
import { ADMIN_AUTH_STYLE } from "./adminAuthStyle";

/**
 * - unknown:  an admin address (admin-{slug}.webriiz.com / admin.custom.com)
 *             whose store does not exist - usually a typo.
 * - inactive: the store exists but is suspended.
 * - platform: the platform's own domain (webriiz.com/admin/login, linked from
 *             the marketing login gateway). No store lives here, so we ask
 *             which store and send the owner to its real admin address.
 */
export type AdminStoreProblem = "unknown" | "inactive" | "platform";

export type AdminStoreCheck =
  | { ok: true; tenant: Store }
  | { ok: false; reason: AdminStoreProblem; host: string };

/**
 * Before showing the store admin sign-in form, make sure this address
 * actually belongs to a live store. Without this check a mistyped address
 * such as admin-zyvorahub.webriiz.com (real store: zyvora-hub) shows a normal
 * sign-in form, every correct password then fails, and the owner has no idea
 * the address is the problem.
 *
 * Uses the same resolver as the protected admin layout and /api/admin/session,
 * so "ok" here means sign-in can really succeed on this host.
 *
 * Only for /admin/login. NOT for /admin/reset-password: that page is opened on
 * the root domain (webriiz.com/admin/reset-password?slug=...) where no store
 * resolves by design - see LoginForm.handleForgotSubmit.
 */
export async function checkAdminStore(): Promise<AdminStoreCheck> {
  const tenant = await getCurrentTenant();
  const h = headers();
  const host = normalizeHostname(h.get("x-forwarded-host") || h.get("host") || "") || "";
  // Set only by middleware (client copies are stripped) for admin hosts.
  const isAdminHost = h.get(IS_ADMIN_HOST_HEADER) === "1";
  if (!tenant) return { ok: false, reason: isAdminHost ? "unknown" : "platform", host };
  if (tenant.status !== "active") return { ok: false, reason: "inactive", host };
  return { ok: true, tenant };
}

/** "Zyvora Hub" / " zyvora_hub " -> "zyvora-hub". Empty when nothing usable is left. */
export function storeNameToSlug(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 63);
}

/**
 * Store finder for the platform-domain case. Returns the store's admin
 * sign-in URL, or null when no active store has that name. Store slugs are
 * already public (every storefront lives at {slug}.webriiz.com), so saying
 * "no store with that name" reveals nothing new.
 */
export async function findStoreAdminLogin(storeName: string): Promise<string | null> {
  const slug = storeNameToSlug(storeName);
  if (!slug) return null;
  const store = await getStoreBySlug(slug).catch(() => null);
  if (!store || store.status !== "active") return null;
  return `${getStoreAdminUrl(store, getPlatformBaseUrl()).replace(/\/$/, "")}/admin/login`;
}

const card = "w-full max-w-md bg-white dark:bg-neutral-800 rounded-2xl shadow-lg p-8";

/** Shown instead of the sign-in form when checkAdminStore() is not ok. */
export default function AdminStoreUnavailable({
  reason,
  host,
  storeQuery,
}: {
  reason: AdminStoreProblem;
  host: string;
  /** platform case only: the name the owner typed that matched no store */
  storeQuery?: string;
}) {
  const platformLogin = `${getPlatformBaseUrl()}/login`;

  if (reason === "platform") {
    return (
      <div style={ADMIN_AUTH_STYLE} className="min-h-screen flex items-center justify-center bg-neutral-50 px-4">
        <div className={card}>
          <h1 className="text-2xl font-semibold text-center text-neutral-900 dark:text-white">Store admin sign in</h1>
          <p className="mt-3 text-sm text-center text-neutral-600 dark:text-neutral-400">
            Every store has its own admin address. Enter your store name and we will take you there.
          </p>
          <form method="get" action="/admin/login" className="mt-6 space-y-4">
            <label className="block">
              <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200">Store name</span>
              <input
                name="store"
                required
                autoFocus
                autoComplete="off"
                defaultValue={storeQuery}
                placeholder="e.g. zyvora-hub"
                className="mt-1.5 block w-full rounded-2xl border border-neutral-200 bg-white px-4 py-3 text-sm dark:border-neutral-700 dark:bg-neutral-900"
              />
              <span className="mt-1.5 block text-xs text-neutral-500 dark:text-neutral-400">
                The part before .webriiz.com in your shop address.
              </span>
            </label>
            {storeQuery && (
              <p role="alert" className="text-xs font-bold text-rose-500 bg-rose-500/10 p-3 rounded-xl border border-rose-500/20">
                No store found with the name &ldquo;{storeQuery}&rdquo;. Check the spelling, including any dashes.
              </p>
            )}
            <button
              type="submit"
              className="w-full rounded-full bg-neutral-900 px-5 py-3 text-sm font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
            >
              Continue
            </button>
          </form>
        </div>
      </div>
    );
  }

  const unknown = reason === "unknown";
  return (
    <div style={ADMIN_AUTH_STYLE} className="min-h-screen flex items-center justify-center bg-neutral-50 px-4">
      <div role="alert" className={`${card} text-center`}>
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
          <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>

        <h1 className="text-xl font-semibold text-neutral-900 dark:text-white">
          {unknown ? "This admin address is not correct" : "This store's admin is not available"}
        </h1>

        {host && (
          <p className="mt-3 inline-block max-w-full break-all rounded-lg bg-neutral-100 px-3 py-1.5 font-mono text-sm text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">
            {host}
          </p>
        )}

        {unknown ? (
          <div className="mt-4 space-y-3 text-sm text-neutral-600 dark:text-neutral-400 text-left">
            <p>No store uses this address, so signing in here will not work, even with the right email and password.</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Check the spelling, including any dashes in the store name.</li>
              <li>Copy the admin link from your welcome email, or ask whoever set up your store.</li>
              <li>Or find your store by name with the button below.</li>
            </ul>
          </div>
        ) : (
          <p className="mt-4 text-sm text-neutral-600 dark:text-neutral-400">
            This store is currently suspended, so its admin panel is closed. Please contact Webriiz support.
          </p>
        )}

        <a
          href={unknown ? `${getPlatformBaseUrl()}/admin/login` : platformLogin}
          className="mt-6 inline-flex w-full items-center justify-center rounded-full bg-neutral-900 px-5 py-3 text-sm font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
        >
          {unknown ? "Find my store's admin" : "Go to Webriiz sign-in"}
        </a>
      </div>
    </div>
  );
}
