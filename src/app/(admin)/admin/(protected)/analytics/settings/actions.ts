"use server";

import { revalidatePath } from "next/cache";
import { revalidateCurrentStorefront } from "@/lib/cache/storefront-cache";
import { tenantCollection } from "@/lib/firebase/tenant-scope";
import { requireAdmin } from "@/lib/firebase/require-admin";
import { stripUndefined } from "@/lib/firebase/repositories/utils";
import { requireCurrentTenant } from "@/lib/tenant/current";
import { adminDb } from "@/lib/firebase/admin";
import { getMetaCapiTokenView, metaCapiTokenWrites, type MetaCapiTokenView } from "@/lib/analytics/meta-capi-token";
import type { AnalyticsSettings } from "@/types/site-settings";

export type SaveAnalyticsResult = { success: true; metaCapi: MetaCapiTokenView } | { success: false; error: string };

/**
 * Public analytics IDs go to siteSettings/analytics; the Meta Conversion API token (secret)
 * goes encrypted to the server-only privateSettings/analytics doc. A blank token keeps the
 * saved one; `clearMetaConversionApiToken` removes it.
 */
export async function updateAnalyticsSettings(
  settings: AnalyticsSettings,
  secrets: { metaConversionApiToken?: string; clearMetaConversionApiToken?: boolean } = {}
): Promise<SaveAnalyticsResult> {
  const decoded = await requireAdmin();
  const tenant = await requireCurrentTenant();
  const store = adminDb().collection("stores").doc(tenant.id);

  // Never store a secret in the public doc, whatever the client sends.
  const integrations = { ...(settings.integrations ?? {}) } as AnalyticsSettings["integrations"] & { metaConversionApiToken?: unknown };
  delete integrations.metaConversionApiToken;

  try {
    const tokenWrites = await metaCapiTokenWrites(
      store,
      { token: secrets.metaConversionApiToken, clear: secrets.clearMetaConversionApiToken },
      decoded.uid
    );
    const col = await tenantCollection("siteSettings");
    const batch = adminDb().batch();
    batch.set(col.doc("analytics"), stripUndefined({ ...settings, integrations }), { merge: true });
    tokenWrites(batch); // after the public write so its delete of a legacy token wins
    await batch.commit();
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Could not save analytics settings." };
  }

  revalidatePath("/admin/analytics/settings");
  revalidatePath("/admin/analytics/marketing");
  revalidateCurrentStorefront();
  return { success: true, metaCapi: await getMetaCapiTokenView(store) };
}
