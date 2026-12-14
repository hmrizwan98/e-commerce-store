import "server-only";
import { storefrontCached } from "@/lib/cache/storefront-cache";
import { tenantCollection } from "@/lib/firebase/tenant-scope";
import { requestMemo } from "@/lib/request-cache";
import { sanitizeShippingSettings } from "@/lib/courier/courier-settings";
import type {
  GeneralSettings,
  PaymentSettings,
  ShippingSettings,
  EmailSettings,
  AnalyticsSettings,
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

const COLLECTION = "siteSettings";

export const DEFAULT_GENERAL_SETTINGS: GeneralSettings = {
  storeName: "Webriiz",
  storeEmail: "support@example.com",
  currency: "PKR",
  currencySymbol: "Rs",
  taxRatePercent: 0,
  taxInclusive: false,
};

export const DEFAULT_SHIPPING_SETTINGS: ShippingSettings = {
  flatRate: 5,
  freeShippingThreshold: 100,
  estimateDaysMin: 3,
  estimateDaysMax: 7,
  trackingEnabled: true,
  trackingMode: "both",
  defaultCourierName: "TCS",
};

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  cod: { enabled: true, instructions: "Pay cash when your order arrives." },
  bankTransfer: { enabled: false, instructions: "", accountName: "", accountNumber: "", bankName: "" },
  jazzcash: { enabled: false, instructions: "", accountName: "", accountNumber: "" },
};

export const DEFAULT_EMAIL_SETTINGS: EmailSettings = {
  fromName: "Webriiz",
  fromEmail: "no-reply@example.com",
};

export const DEFAULT_ANALYTICS_SETTINGS: AnalyticsSettings = {
  integrations: {},
  alerts: {
    trafficSpikePercent: 50,
    salesSpikePercent: 50,
    conversionDropPercent: 30,
  },
};

export const DEFAULT_WHATSAPP_SETTINGS: WhatsAppSettings = {
  enabled: false,
  defaultMessage: "Hi! I have a question about your products.",
};

export const DEFAULT_BRANDING_SETTINGS: BrandingSettings = {
  primaryColor: "#0284c7",
  secondaryColor: "#16a34a",
  fontFamily: "poppins",
  borderRadius: "md",
};

export const DEFAULT_LOCALIZATION_SETTINGS: LocalizationSettings = {
  language: "en",
  dateFormat: "MMM D, YYYY",
  numberFormat: "1,234.56",
  direction: "ltr",
};

export const DEFAULT_SEO_SETTINGS: SeoSettings = {
  twitterCard: "summary_large_image",
  robots: "index, follow",
  sitemapChangeFrequency: "weekly",
  sitemapPriority: 0.5,
};

export const DEFAULT_EMAIL_TEMPLATES_SETTINGS: EmailTemplatesSettings = {
  welcome: { subject: "Welcome to {{storeName}}!", enabled: true },
  // Same subject order emails have always had (no store has a saved emailTemplates doc yet).
  orderConfirmation: { subject: "{{storeName}}: Order Confirmation #{{orderNumber}}", enabled: true },
  passwordReset: { subject: "Reset your password", enabled: true },
  contact: { subject: "We received your message", enabled: true },
  newsletter: { subject: "What's new at {{storeName}}", enabled: false },
};

export const DEFAULT_INTEGRATIONS_SETTINGS: IntegrationsSettings = {
  smtp: { enabled: false },
  recaptcha: { enabled: false },
};

export const DEFAULT_NOTIFICATIONS_SETTINGS: NotificationsSettings = {
  email: { enabled: true },
  push: { enabled: false },
  sms: { enabled: false },
  whatsapp: { enabled: false },
};

export const DEFAULT_ADVANCED_SETTINGS: AdvancedSettings = {
  maintenanceMode: false,
  cacheVersion: "1",
  debugFlag: false,
  themeRebuildFlag: false,
};

export const DEFAULT_COMMISSION_SETTINGS: CommissionSettings = {
  type: "none",
  value: 0,
};

export const DEFAULT_TAX_SETTINGS: TaxSettings = {
  taxRegistered: false,
};

/** Memoized per-request (requestMemo) - read-heavy, rarely-changing, and
 * already re-fetched independently by several pages in the same request as
 * the root layout's own theme/settings resolution (checkout, cart, contact,
 * onboarding) - same dedup this codebase already applies to getCurrentTenant(). */
async function getGeneralSettingsUncached(): Promise<GeneralSettings> {
  return requestMemo("general-settings", async () => {
    const col = await tenantCollection(COLLECTION);
    const doc = await col.doc("general").get();
    return doc.exists ? { ...DEFAULT_GENERAL_SETTINGS, ...doc.data() } : DEFAULT_GENERAL_SETTINGS;
  });
}

async function getShippingSettingsUncached(): Promise<ShippingSettings> {
  return requestMemo("shipping-settings", async () => {
    const col = await tenantCollection(COLLECTION);
    const doc = await col.doc("shipping").get();
    // Never hand courier credentials (legacy stores may still have them here) to any page.
    return doc.exists ? sanitizeShippingSettings({ ...DEFAULT_SHIPPING_SETTINGS, ...doc.data() }) : DEFAULT_SHIPPING_SETTINGS;
  });
}

async function getPaymentSettingsUncached(): Promise<PaymentSettings> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc("payments").get();
  return doc.exists
    ? ({ ...DEFAULT_PAYMENT_SETTINGS, ...doc.data() } as PaymentSettings)
    : DEFAULT_PAYMENT_SETTINGS;
}

export async function getEmailSettings(): Promise<EmailSettings> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc("email").get();
  return doc.exists ? { ...DEFAULT_EMAIL_SETTINGS, ...doc.data() } : DEFAULT_EMAIL_SETTINGS;
}

async function getAnalyticsSettingsUncached(): Promise<AnalyticsSettings> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc("analytics").get();
  if (!doc.exists) return DEFAULT_ANALYTICS_SETTINGS;
  const data = doc.data() as Partial<AnalyticsSettings>;
  // Legacy stores may still have the Meta CAPI token here - never pass it on to any page.
  const { metaConversionApiToken: _secret, ...integrations } = (data.integrations ?? {}) as AnalyticsSettings["integrations"] & {
    metaConversionApiToken?: unknown;
  };
  return {
    integrations: { ...DEFAULT_ANALYTICS_SETTINGS.integrations, ...integrations },
    alerts: { ...DEFAULT_ANALYTICS_SETTINGS.alerts, ...data.alerts },
  };
}

async function getWhatsAppSettingsUncached(): Promise<WhatsAppSettings> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc("whatsapp").get();
  return doc.exists
    ? ({ ...DEFAULT_WHATSAPP_SETTINGS, ...doc.data() } as WhatsAppSettings)
    : DEFAULT_WHATSAPP_SETTINGS;
}

async function getBrandingSettingsUncached(): Promise<BrandingSettings> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc("branding").get();
  return doc.exists ? { ...DEFAULT_BRANDING_SETTINGS, ...doc.data() } : DEFAULT_BRANDING_SETTINGS;
}

async function getLocalizationSettingsUncached(): Promise<LocalizationSettings> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc("localization").get();
  return doc.exists ? { ...DEFAULT_LOCALIZATION_SETTINGS, ...doc.data() } : DEFAULT_LOCALIZATION_SETTINGS;
}

async function getSeoSettingsUncached(): Promise<SeoSettings> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc("seo").get();
  return doc.exists ? { ...DEFAULT_SEO_SETTINGS, ...doc.data() } : DEFAULT_SEO_SETTINGS;
}

export async function getEmailTemplatesSettings(): Promise<EmailTemplatesSettings> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc("emailTemplates").get();
  if (!doc.exists) return DEFAULT_EMAIL_TEMPLATES_SETTINGS;
  const data = doc.data() as Partial<EmailTemplatesSettings>;
  return {
    welcome: { ...DEFAULT_EMAIL_TEMPLATES_SETTINGS.welcome, ...data.welcome },
    orderConfirmation: { ...DEFAULT_EMAIL_TEMPLATES_SETTINGS.orderConfirmation, ...data.orderConfirmation },
    passwordReset: { ...DEFAULT_EMAIL_TEMPLATES_SETTINGS.passwordReset, ...data.passwordReset },
    contact: { ...DEFAULT_EMAIL_TEMPLATES_SETTINGS.contact, ...data.contact },
    newsletter: { ...DEFAULT_EMAIL_TEMPLATES_SETTINGS.newsletter, ...data.newsletter },
  };
}

export async function getIntegrationsSettings(): Promise<IntegrationsSettings> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc("integrations").get();
  if (!doc.exists) return DEFAULT_INTEGRATIONS_SETTINGS;
  const data = doc.data() as Partial<IntegrationsSettings>;
  return {
    smtp: { ...DEFAULT_INTEGRATIONS_SETTINGS.smtp, ...data.smtp },
    recaptcha: { ...DEFAULT_INTEGRATIONS_SETTINGS.recaptcha, ...data.recaptcha },
  };
}

export async function getNotificationsSettings(): Promise<NotificationsSettings> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc("notifications").get();
  if (!doc.exists) return DEFAULT_NOTIFICATIONS_SETTINGS;
  const data = doc.data() as Partial<NotificationsSettings>;
  return {
    email: { ...DEFAULT_NOTIFICATIONS_SETTINGS.email, ...data.email },
    push: { ...DEFAULT_NOTIFICATIONS_SETTINGS.push, ...data.push },
    sms: { ...DEFAULT_NOTIFICATIONS_SETTINGS.sms, ...data.sms },
    whatsapp: { ...DEFAULT_NOTIFICATIONS_SETTINGS.whatsapp, ...data.whatsapp },
  };
}

export async function getAdvancedSettings(): Promise<AdvancedSettings> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc("advanced").get();
  return doc.exists ? { ...DEFAULT_ADVANCED_SETTINGS, ...doc.data() } : DEFAULT_ADVANCED_SETTINGS;
}

export async function getCommissionSettings(): Promise<CommissionSettings> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc("commission").get();
  return doc.exists
    ? ({ ...DEFAULT_COMMISSION_SETTINGS, ...doc.data() } as CommissionSettings)
    : DEFAULT_COMMISSION_SETTINGS;
}

async function getTaxSettingsUncached(): Promise<TaxSettings> {
  const col = await tenantCollection(COLLECTION);
  const doc = await col.doc("tax").get();
  return doc.exists ? { ...DEFAULT_TAX_SETTINGS, ...doc.data() } : DEFAULT_TAX_SETTINGS;
}

// Storefront data cache (src/lib/cache/storefront-cache.ts): served from the per-store cache on
// storefront pages, live everywhere else (admin, actions, cart/checkout...). Cleared on every
// write to this store's content.
export const getGeneralSettings = storefrontCached("getGeneralSettings", getGeneralSettingsUncached);
export const getShippingSettings = storefrontCached("getShippingSettings", getShippingSettingsUncached);
export const getPaymentSettings = storefrontCached("getPaymentSettings", getPaymentSettingsUncached);
export const getAnalyticsSettings = storefrontCached("getAnalyticsSettings", getAnalyticsSettingsUncached);
export const getWhatsAppSettings = storefrontCached("getWhatsAppSettings", getWhatsAppSettingsUncached);
export const getBrandingSettings = storefrontCached("getBrandingSettings", getBrandingSettingsUncached);
export const getLocalizationSettings = storefrontCached("getLocalizationSettings", getLocalizationSettingsUncached);
export const getSeoSettings = storefrontCached("getSeoSettings", getSeoSettingsUncached);
export const getTaxSettings = storefrontCached("getTaxSettings", getTaxSettingsUncached);
