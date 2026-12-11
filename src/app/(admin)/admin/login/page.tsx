import React from "react";
import LoginForm from "./LoginForm";
import { ADMIN_AUTH_STYLE } from "@/components/admin/adminAuthStyle";
import { redirect } from "next/navigation";
import AdminStoreUnavailable, { checkAdminStore, findStoreAdminLogin } from "@/components/admin/AdminStoreUnavailable";

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams?: { store?: string | string[] };
}) {
  // Passed through so a self-service "Forgot password?" reset link can be built against a
  // stable root domain + ?slug= instead of this tenant's own admin-{slug} subdomain - see
  // LoginForm.tsx's handleForgotSubmit for why (Firebase's Authorized Domains list can't
  // contain every per-tenant subdomain that will ever be provisioned).
  // A mistyped / unknown / suspended store address gets a clear message instead
  // of a sign-in form where every password would fail.
  const check = await checkAdminStore();
  if (!check.ok) {
    // Platform domain: "which store?" finder -> that store's own admin address.
    const raw = searchParams?.store;
    const storeQuery = (Array.isArray(raw) ? raw[0] : raw)?.trim().slice(0, 80) || undefined;
    if (check.reason === "platform" && storeQuery) {
      const target = await findStoreAdminLogin(storeQuery);
      if (target) redirect(target);
    }
    return (
      <AdminStoreUnavailable
        reason={check.reason}
        host={check.host}
        storeQuery={check.reason === "platform" ? storeQuery : undefined}
      />
    );
  }
  const tenant = check.tenant;

  return (
    <div style={ADMIN_AUTH_STYLE} className="min-h-screen flex items-center justify-center bg-neutral-50 px-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-lg p-8">
        <h1 className="text-2xl font-semibold text-center text-neutral-900 mb-8">Admin sign in</h1>
        <LoginForm tenantSlug={tenant?.slug} />
      </div>
    </div>
  );
}
