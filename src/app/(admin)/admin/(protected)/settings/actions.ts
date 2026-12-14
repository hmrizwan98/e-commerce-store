"use server";

import { revalidatePath } from "next/cache";
import { revalidateCurrentStorefront } from "@/lib/cache/storefront-cache";
import { tenantCollection } from "@/lib/firebase/tenant-scope";
import { requireAdmin } from "@/lib/firebase/require-admin";
import { stripUndefined } from "@/lib/firebase/repositories/utils";
import { requireCurrentTenant } from "@/lib/tenant/current";
import { queueBackupExport, queueBackupImport } from "@/lib/firebase/services/backup-service";
import { createSuperAdminNotification } from "@/lib/firebase/repositories/superadmin-notifications";
import { formatPhoneNumber } from "@/lib/notifications/whatsapp-service";
import { adminDb } from "@/lib/firebase/admin";
import { FieldValue } from "firebase-admin/firestore";
import { getCourierSettingsView, saveCourierSettings } from "@/lib/courier/courier-credentials";
import type { CourierSettingsInput, CourierSettingsView } from "@/lib/courier/courier-settings";
import type {
  GeneralSettings,
  ShippingSettings,
  PaymentSettings,
  EmailSettings,
  WhatsAppSettings,
  BrandingSettings,
  LocalizationSettings,
  SeoSettings,
  EmailTemplatesSettings,
  IntegrationsSettings,
  NotificationsSettings,
  AdvancedSettings,
  CommissionSettings,
  TaxSettings,
} from "@/types/site-settings";

function revalidateStorefront() {
  revalidatePath("/admin/settings");
  revalidateCurrentStorefront();
}

export async function updateGeneralSettings(settings: GeneralSettings): Promise<void> {
  await requireAdmin();
  const col = await tenantCollection("siteSettings");
  await col.doc("general").set(stripUndefined(settings), { merge: true });
  revalidateStorefront();
}

export async function updateShippingSettings(settings: ShippingSettings): Promise<void> {
  await requireAdmin();
  // Courier settings have their own action (credentials must never be written to this
  // storefront-readable doc), so any `courier` sent here is ignored.
  const { courier: _ignored, ...rest } = settings;
  const flatRate = Number(rest.flatRate);
  if (!Number.isFinite(flatRate) || flatRate < 0) throw new Error("Delivery charge must be 0 or more.");
  // Optional numbers: a blank/0 value means "turned off". With merge:true a plain undefined would be
  // stripped and the OLD value kept (free delivery could never be switched off), so delete explicitly.
  const optional = (v: unknown) => {
    const n = Number(v);
    return v != null && Number.isFinite(n) && n > 0 ? n : FieldValue.delete();
  };
  const col = await tenantCollection("siteSettings");
  await col.doc("shipping").set(
    {
      ...stripUndefined(rest),
      flatRate,
      freeShippingThreshold: optional(rest.freeShippingThreshold),
      estimateDaysMin: optional(rest.estimateDaysMin),
      estimateDaysMax: optional(rest.estimateDaysMax),
    },
    { merge: true },
  );
  revalidateStorefront();
}

export type SaveCourierResult = { success: true; view: CourierSettingsView } | { success: false; error: string };

/**
 * Courier provider + credentials. Credentials go encrypted into the server-only
 * privateSettings/courier doc; blank credential fields keep the saved value. Returns the
 * masked view (never the secrets) for the form.
 */
export async function updateCourierSettings(input: CourierSettingsInput): Promise<SaveCourierResult> {
  const decoded = await requireAdmin();
  const tenant = await requireCurrentTenant();
  const store = adminDb().collection("stores").doc(tenant.id);
  try {
    await saveCourierSettings(store, input, decoded.uid);
  } catch (err) {
    // resolveCourierSave / SecretBoxError messages are written for the admin and never contain secrets.
    return { success: false, error: err instanceof Error ? err.message : "Could not save courier settings." };
  }
  revalidateStorefront();
  return { success: true, view: await getCourierSettingsView(store) };
}

export async function updatePaymentSettings(settings: PaymentSettings): Promise<void> {
  await requireAdmin();
  const col = await tenantCollection("siteSettings");
  await col.doc("payments").set(stripUndefined(settings), { merge: true });
  revalidateStorefront();
}

export async function updateEmailSettings(settings: EmailSettings): Promise<void> {
  await requireAdmin();
  const col = await tenantCollection("siteSettings");
  await col.doc("email").set(stripUndefined(settings), { merge: true });
  revalidateStorefront();
}

export async function updateWhatsAppSettings(settings: WhatsAppSettings): Promise<void> {
  await requireAdmin();
  if (settings.enabled && !settings.phoneNumber?.trim()) {
    throw new Error("Please enter a WhatsApp number before enabling the WhatsApp button.");
  }
  // Normalize server-side regardless of input source (client-side digit-stripping is a
  // convenience, not a guarantee) so a malformed stored value can never produce a broken
  // wa.me link on the storefront.
  const normalized: WhatsAppSettings = {
    ...settings,
    phoneNumber: settings.phoneNumber ? formatPhoneNumber(settings.phoneNumber) : settings.phoneNumber,
  };
  const col = await tenantCollection("siteSettings");
  await col.doc("whatsapp").set(stripUndefined(normalized), { merge: true });
  revalidateStorefront();
}

export async function updateBrandingSettings(settings: BrandingSettings): Promise<void> {
  await requireAdmin();
  const col = await tenantCollection("siteSettings");
  await col.doc("branding").set(stripUndefined(settings), { merge: true });
  revalidateStorefront();
}

export async function updateLocalizationSettings(settings: LocalizationSettings): Promise<void> {
  await requireAdmin();
  const col = await tenantCollection("siteSettings");
  await col.doc("localization").set(stripUndefined(settings), { merge: true });
  revalidateStorefront();
}

export async function updateSeoSettings(settings: SeoSettings): Promise<void> {
  await requireAdmin();
  const col = await tenantCollection("siteSettings");
  await col.doc("seo").set(stripUndefined(settings), { merge: true });
  revalidateStorefront();
}

export async function updateEmailTemplatesSettings(settings: EmailTemplatesSettings): Promise<void> {
  await requireAdmin();
  const col = await tenantCollection("siteSettings");
  await col.doc("emailTemplates").set(stripUndefined(settings), { merge: true });
  revalidateStorefront();
}

export async function updateIntegrationsSettings(settings: IntegrationsSettings): Promise<void> {
  await requireAdmin();
  const col = await tenantCollection("siteSettings");
  await col.doc("integrations").set(stripUndefined(settings), { merge: true });
  revalidateStorefront();
}

export async function updateNotificationsSettings(settings: NotificationsSettings): Promise<void> {
  await requireAdmin();
  const col = await tenantCollection("siteSettings");
  await col.doc("notifications").set(stripUndefined(settings), { merge: true });
  revalidateStorefront();
}

export async function updateAdvancedSettings(settings: AdvancedSettings): Promise<void> {
  await requireAdmin();
  const col = await tenantCollection("siteSettings");
  await col.doc("advanced").set(stripUndefined(settings), { merge: true });
  revalidateStorefront();
}

export async function updateTaxSettings(settings: TaxSettings): Promise<void> {
  await requireAdmin();
  const col = await tenantCollection("siteSettings");
  await col.doc("tax").set(stripUndefined(settings), { merge: true });
  revalidateStorefront();
}

export type BackupRequestResult = { ok: true } | { ok: false; error: string };

/** Store Admin backup request: one open (pending/approved) request per type at a time, and
 * the platform (Super Admin) is notified. Only a REQUEST is recorded - no backup is produced
 * here (see src/lib/firebase/services/backup-service.ts). */
async function requestBackup(kind: "export" | "import"): Promise<BackupRequestResult> {
  await requireAdmin();
  try {
    const store = await requireCurrentTenant();
    const col = await tenantCollection("backupHistory");
    const open = await col.where("status", "in", ["queued", "approved"]).limit(20).get();
    if (open.docs.some((d) => d.data().type === kind)) {
      return { ok: false, error: `You already have an open ${kind} request - the platform will process it.` };
    }
    const backupId = kind === "export" ? await queueBackupExport() : await queueBackupImport();
    await createSuperAdminNotification({
      type: "backup_request",
      storeId: store.id,
      storeName: store.name,
      title: `${store.name} requested a backup ${kind}`,
      refId: `${store.id}__${backupId}`,
      href: "/notifications",
    }).catch((err) => console.error("[backup] notification failed", err));
    revalidatePath("/admin/settings");
    return { ok: true };
  } catch (err) {
    console.error("[backup] request failed", err);
    return { ok: false, error: "Could not send the request. Please try again." };
  }
}

export async function requestBackupExport(): Promise<BackupRequestResult> {
  return requestBackup("export");
}

export async function requestBackupImport(): Promise<BackupRequestResult> {
  return requestBackup("import");
}

/**
 * Settings → Branding used to have free-text logo/favicon/loading-logo URL fields the
 * storefront never read. The Theme Customizer is the single source of truth now; an old
 * value can be copied into the theme ONLY when the theme has no image in that slot.
 */
export async function adoptLegacyBrandingLogoAction(field: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireAdmin();
  const { getBrandingSettings } = await import("@/lib/firebase/repositories/site-settings");
  const { getActiveThemeConfig, saveThemeLogos } = await import("@/lib/theme/theme-repository");
  const { legacyLogoAdoption } = await import("@/lib/theme/theme-safety");
  const [branding, theme] = await Promise.all([getBrandingSettings(), getActiveThemeConfig()]);
  const decision = legacyLogoAdoption(field, (branding as unknown as Record<string, unknown>)[field], (theme.logos ?? {}) as Record<string, string | undefined>);
  if (!decision.ok) return decision;
  await saveThemeLogos({ [decision.key]: decision.value });
  revalidateCurrentStorefront();
  return { ok: true };
}
