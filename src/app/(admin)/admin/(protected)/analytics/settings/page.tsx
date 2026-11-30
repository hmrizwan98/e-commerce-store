import React from "react";
import AnalyticsNav from "@/components/admin/analytics/AnalyticsNav";
import SettingsForm from "./SettingsForm";
import { getAnalyticsSettings } from "@/lib/firebase/repositories/site-settings";
import { requireCurrentTenant } from "@/lib/tenant/current";
import { adminDb } from "@/lib/firebase/admin";
import { getMetaCapiTokenView } from "@/lib/analytics/meta-capi-token";

export const dynamic = "force-dynamic";

export default async function AdminAnalyticsSettingsPage() {
  const tenant = await requireCurrentTenant();
  const [settings, metaCapi] = await Promise.all([
    getAnalyticsSettings(),
    // Masked hint only - the token itself never reaches the browser.
    getMetaCapiTokenView(adminDb().collection("stores").doc(tenant.id)),
  ]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Analytics Settings</h1>
      <AnalyticsNav />
      <SettingsForm settings={settings} metaCapi={metaCapi} />
    </div>
  );
}
