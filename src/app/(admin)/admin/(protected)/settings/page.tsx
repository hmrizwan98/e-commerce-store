import React from "react";
import {
  getGeneralSettings,
  getShippingSettings,
  getPaymentSettings,
  getEmailSettings,
  getWhatsAppSettings,
  getBrandingSettings,
  getLocalizationSettings,
  getSeoSettings,
  getEmailTemplatesSettings,
  getIntegrationsSettings,
  getNotificationsSettings,
  getAdvancedSettings,
  getAnalyticsSettings,
  getTaxSettings,
} from "@/lib/firebase/repositories/site-settings";
import { getBackupHistory } from "@/lib/firebase/repositories/backup-history";
import SettingsPageClient from "./SettingsPageClient";
import { isCatalogueStore } from "@/lib/store-mode/store-mode";
import { requireCurrentTenant } from "@/lib/tenant/current";
import { getStoreById } from "@/lib/firebase/repositories/stores";
import { getCustomDomainView } from "@/lib/domains/custom-domain-service";
import { getEffectiveCommissionPolicy, getPendingCommissionRequest } from "@/lib/finance/commission-service";
import { getActiveThemeConfig } from "@/lib/theme/theme-repository";
import { isWhatsAppGatewayConfigured } from "@/lib/notifications/whatsapp-service";
import { adminDb } from "@/lib/firebase/admin";
import { getCourierSettingsView } from "@/lib/courier/courier-credentials";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage({ searchParams }: { searchParams?: { tab?: string } }) {
  const [
    general,
    shipping,
    payments,
    email,
    whatsapp,
    branding,
    localization,
    seo,
    emailTemplates,
    integrations,
    notifications,
    advanced,
    analytics,
    backupHistory,
    tax,
    store,
  ] = await Promise.all([
    getGeneralSettings(),
    getShippingSettings(),
    getPaymentSettings(),
    getEmailSettings(),
    getWhatsAppSettings(),
    getBrandingSettings(),
    getLocalizationSettings(),
    getSeoSettings(),
    getEmailTemplatesSettings(),
    getIntegrationsSettings(),
    getNotificationsSettings(),
    getAdvancedSettings(),
    getAnalyticsSettings(),
    getBackupHistory(),
    getTaxSettings(),
    // Fresh read (not the request-memoized tenant) so the domain status is current.
    requireCurrentTenant().then((t) => getStoreById(t.id)),
  ]);

  const commissionStoreId = store?.id ?? (await requireCurrentTenant()).id;
  const [effectiveCommission, pendingCommission, courier] = await Promise.all([
    getEffectiveCommissionPolicy(commissionStoreId, store),
    getPendingCommissionRequest(commissionStoreId),
    // Masked view only (hints like "••••1234") - courier credentials never reach the browser.
    getCourierSettingsView(adminDb().collection("stores").doc(commissionStoreId)),
  ]);
  const commissionState = { effective: effectiveCommission, pending: pendingCommission };
  const themeLogos = (await getActiveThemeConfig()).logos ?? {};

  return (
    <div className="space-y-6">
      <div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-50 dark:bg-primary-950/40 border border-primary-200 dark:border-primary-800/60 text-primary-600 dark:text-primary-400 text-xs font-semibold uppercase tracking-wider mb-2">
          ⚙️ System &amp; Store Configuration
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Store Settings
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
          Manage general store details, payments, taxes, shipping, localization, integrations, and backups.
        </p>
      </div>
      <SettingsPageClient
        initialTab={searchParams?.tab}
        general={general}
        shipping={shipping}
        courier={courier}
        payments={payments}
        email={email}
        whatsapp={whatsapp}
        branding={branding}
        localization={localization}
        seo={seo}
        emailTemplates={emailTemplates}
        integrations={integrations}
        notifications={notifications}
        advanced={advanced}
        analytics={analytics}
        backupHistory={backupHistory}
        commissionState={commissionState}
        tax={tax}
        domain={getCustomDomainView(store ?? (await requireCurrentTenant()))}
        // Booleans only - provider keys/URLs never reach the browser.
        channels={{ emailProvider: Boolean(process.env.RESEND_API_KEY), whatsappGateway: isWhatsAppGatewayConfigured() }}
        isCatalogue={isCatalogueStore(store ?? (await requireCurrentTenant()))}
        themeLogos={{
          logoLight: themeLogos.logoLight || undefined,
          favicon: themeLogos.favicon || undefined,
          appleTouchIcon: themeLogos.appleTouchIcon || undefined,
          loadingLogo: themeLogos.loadingLogo || undefined,
        }}
      />
    </div>
  );
}
