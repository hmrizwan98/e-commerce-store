/**
 * Pure shapes/rules for courier settings (no Firestore, no secrets handling) so they can be
 * unit-tested and shared by the server code.
 *
 * Where the data lives:
 *  - stores/{id}/siteSettings/shipping.courier   PUBLIC doc (storefront-readable by rules):
 *      only { provider, autoBookOnShip, autoTrackEnabled } - never credentials.
 *  - stores/{id}/privateSettings/courier          SERVER-ONLY: credentials (encrypted) and
 *      pickup address / origin city.
 * Older stores may still have plaintext credentials in the public doc ("legacy"); they are
 * read as a fallback and removed from the public doc on the next save / by the migration script.
 */
import type { ShippingSettings } from "@/types/site-settings";

export const COURIER_PROVIDERS = ["none", "postex", "leopards", "trax"] as const;
export type CourierProvider = (typeof COURIER_PROVIDERS)[number];

export type PublicCourierSettings = {
  provider: CourierProvider;
  autoBookOnShip?: boolean;
  autoTrackEnabled?: boolean;
};

/** Decrypted credentials - server memory only, never returned to a browser. */
export interface CourierCredentials {
  postex?: { apiToken: string; pickupAddress?: string; originCity?: string };
  leopards?: { apiKey: string; apiPassword: string; originCity?: string };
}

/** What the admin settings page may see: hints, never the secrets. */
export interface CourierSettingsView {
  provider: CourierProvider;
  autoBookOnShip: boolean;
  autoTrackEnabled: boolean;
  postex: { tokenHint: string | null; pickupAddress: string; originCity: string };
  leopards: { keyHint: string | null; passwordSaved: boolean; originCity: string };
  /** A saved credential could not be decrypted (wrong/changed server key) - must be re-entered. */
  unreadable: boolean;
  /** Credentials are still in the old public location (fixed by saving once). */
  legacyPublic: boolean;
  /** SECRETS_ENCRYPTION_KEY is configured - otherwise new credentials can't be saved. */
  encryptionReady: boolean;
}

/** Admin input. Blank credential fields mean "keep the saved value". */
export interface CourierSettingsInput {
  provider: CourierProvider;
  autoBookOnShip?: boolean;
  autoTrackEnabled?: boolean;
  postex?: { apiToken?: string; pickupAddress?: string; originCity?: string };
  leopards?: { apiKey?: string; apiPassword?: string; originCity?: string };
}

export function isCourierProvider(v: unknown): v is CourierProvider {
  return typeof v === "string" && (COURIER_PROVIDERS as readonly string[]).includes(v);
}

/** Public part only - strips any legacy credentials, pickup address and cities. */
export function toPublicCourier(courier: unknown): PublicCourierSettings | undefined {
  if (!courier || typeof courier !== "object") return undefined;
  const c = courier as Record<string, unknown>;
  return {
    provider: isCourierProvider(c.provider) ? c.provider : "none",
    ...(typeof c.autoBookOnShip === "boolean" ? { autoBookOnShip: c.autoBookOnShip } : {}),
    ...(typeof c.autoTrackEnabled === "boolean" ? { autoTrackEnabled: c.autoTrackEnabled } : {}),
  };
}

/** ShippingSettings safe to hand to any page/component: courier reduced to its public part. */
export function sanitizeShippingSettings<T extends ShippingSettings>(settings: T): T {
  if (!("courier" in settings)) return settings;
  const courier = toPublicCourier(settings.courier);
  const out = { ...settings } as T & { courier?: unknown };
  if (courier) out.courier = courier;
  else delete out.courier;
  return out;
}

const MAX_SECRET = 500;
const MAX_TEXT = 300;

function clean(v: unknown, max: number, label: string): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string") throw new Error(`${label} must be text.`);
  const t = v.trim();
  if (t.length > max) throw new Error(`${label} is too long.`);
  return t || undefined;
}

/**
 * Merges admin input with the saved credentials and checks the selected provider is complete.
 * Returns the full credential set to store (plaintext - the caller encrypts it).
 */
export function resolveCourierSave(
  input: CourierSettingsInput,
  existing: CourierCredentials
): { publicCourier: PublicCourierSettings; credentials: CourierCredentials } {
  if (!input || !isCourierProvider(input.provider)) throw new Error("Choose a valid courier provider.");
  const provider = input.provider;
  const publicCourier: PublicCourierSettings = {
    provider,
    autoBookOnShip: Boolean(input.autoBookOnShip),
    autoTrackEnabled: input.autoTrackEnabled !== false,
  };

  // "Self-managed" (none) is an explicit choice to disconnect: saved credentials are removed.
  if (provider === "none") return { publicCourier, credentials: {} };

  const credentials: CourierCredentials = {};

  const pToken = clean(input.postex?.apiToken, MAX_SECRET, "PostEx API token") ?? existing.postex?.apiToken;
  const pPickup = input.postex && "pickupAddress" in input.postex
    ? clean(input.postex.pickupAddress, MAX_TEXT, "Pickup address")
    : existing.postex?.pickupAddress;
  const pCity = input.postex && "originCity" in input.postex
    ? clean(input.postex.originCity, MAX_TEXT, "Origin city")
    : existing.postex?.originCity;
  if (pToken) credentials.postex = { apiToken: pToken, ...(pPickup ? { pickupAddress: pPickup } : {}), ...(pCity ? { originCity: pCity } : {}) };

  const lKey = clean(input.leopards?.apiKey, MAX_SECRET, "Leopards API key") ?? existing.leopards?.apiKey;
  const lPass = clean(input.leopards?.apiPassword, MAX_SECRET, "Leopards API password") ?? existing.leopards?.apiPassword;
  const lCity = input.leopards && "originCity" in input.leopards
    ? clean(input.leopards.originCity, MAX_TEXT, "Origin city")
    : existing.leopards?.originCity;
  if (lKey && lPass) credentials.leopards = { apiKey: lKey, apiPassword: lPass, ...(lCity ? { originCity: lCity } : {}) };

  if (provider === "postex" && !credentials.postex) throw new Error("Enter your PostEx API token.");
  if (provider === "leopards" && !credentials.leopards) throw new Error("Enter your Leopards API key and API password.");

  return { publicCourier, credentials };
}
