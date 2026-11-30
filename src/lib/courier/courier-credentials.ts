import "server-only";
import { FieldValue, type DocumentReference } from "firebase-admin/firestore";
import { decryptSecret, encryptSecret, isEncryptedSecret, isSecretBoxConfigured, secretHint } from "@/lib/secrets/secret-box";
import {
  resolveCourierSave,
  toPublicCourier,
  type CourierCredentials,
  type CourierSettingsInput,
  type CourierSettingsView,
  type PublicCourierSettings,
} from "./courier-settings";

/**
 * Courier credentials storage (see courier-settings.ts for the layout). Functions take the
 * store's DocumentReference so they work in requests, background jobs and emulator tests;
 * callers must pass the store resolved on the server (never a client-supplied id).
 */

type Rec = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

const publicShippingRef = (store: DocumentReference) => store.collection("siteSettings").doc("shipping");
const privateCourierRef = (store: DocumentReference) => store.collection("privateSettings").doc("courier");

/** Decrypts one stored value. Legacy plaintext (old public doc) is accepted only where `allowPlain`. */
function open(v: unknown, allowPlain: boolean, onError: () => void): string | undefined {
  if (isEncryptedSecret(v)) {
    try {
      return decryptSecret(v);
    } catch {
      onError();
      return undefined;
    }
  }
  return allowPlain ? str(v) : undefined;
}

export interface LoadedCourierSettings {
  publicCourier: PublicCourierSettings;
  credentials: CourierCredentials;
  unreadable: boolean;
  legacyPublic: boolean;
}

export async function loadCourierSettings(store: DocumentReference): Promise<LoadedCourierSettings> {
  const [pubSnap, privSnap] = await Promise.all([publicShippingRef(store).get(), privateCourierRef(store).get()]);
  const pubCourier = ((pubSnap.data() ?? {}) as Rec).courier as Rec | undefined;
  const priv = (privSnap.data() ?? {}) as Rec;
  let unreadable = false;
  const fail = () => (unreadable = true);

  const legacyP = (pubCourier?.postex ?? {}) as Rec;
  const legacyL = (pubCourier?.leopards ?? {}) as Rec;
  const legacyPublic = Boolean(str(legacyP.apiToken) || str(legacyL.apiKey) || str(legacyL.apiPassword));

  const pp = (priv.postex ?? {}) as Rec;
  const pl = (priv.leopards ?? {}) as Rec;
  const credentials: CourierCredentials = {};

  // Private (encrypted) values win; legacy public plaintext is only a fallback until migrated.
  const postexToken = open(pp.apiToken, false, fail) ?? str(legacyP.apiToken);
  if (postexToken) {
    const pickupAddress = str(pp.pickupAddress) ?? str(legacyP.pickupAddress);
    const originCity = str(pp.originCity) ?? str(legacyP.originCity);
    credentials.postex = { apiToken: postexToken, ...(pickupAddress ? { pickupAddress } : {}), ...(originCity ? { originCity } : {}) };
  }
  const lKey = open(pl.apiKey, false, fail) ?? str(legacyL.apiKey);
  const lPass = open(pl.apiPassword, false, fail) ?? str(legacyL.apiPassword);
  if (lKey && lPass) {
    const originCity = str(pl.originCity) ?? str(legacyL.originCity);
    credentials.leopards = { apiKey: lKey, apiPassword: lPass, ...(originCity ? { originCity } : {}) };
  }

  return {
    publicCourier: toPublicCourier(pubCourier) ?? { provider: "none" },
    credentials,
    unreadable,
    legacyPublic,
  };
}

/** Admin view: hints only. */
export async function getCourierSettingsView(store: DocumentReference): Promise<CourierSettingsView> {
  const { publicCourier, credentials, unreadable, legacyPublic } = await loadCourierSettings(store);
  return {
    provider: publicCourier.provider,
    autoBookOnShip: Boolean(publicCourier.autoBookOnShip),
    autoTrackEnabled: publicCourier.autoTrackEnabled !== false,
    postex: {
      tokenHint: secretHint(credentials.postex?.apiToken),
      pickupAddress: credentials.postex?.pickupAddress ?? "",
      originCity: credentials.postex?.originCity ?? "",
    },
    leopards: {
      keyHint: secretHint(credentials.leopards?.apiKey),
      passwordSaved: Boolean(credentials.leopards?.apiPassword),
      originCity: credentials.leopards?.originCity ?? "",
    },
    unreadable,
    legacyPublic,
    encryptionReady: isSecretBoxConfigured(),
  };
}

function encryptCredentials(c: CourierCredentials): Rec {
  const out: Rec = {};
  if (c.postex) {
    out.postex = {
      apiToken: encryptSecret(c.postex.apiToken),
      ...(c.postex.pickupAddress ? { pickupAddress: c.postex.pickupAddress } : {}),
      ...(c.postex.originCity ? { originCity: c.postex.originCity } : {}),
    };
  }
  if (c.leopards) {
    out.leopards = {
      apiKey: encryptSecret(c.leopards.apiKey),
      apiPassword: encryptSecret(c.leopards.apiPassword),
      ...(c.leopards.originCity ? { originCity: c.leopards.originCity } : {}),
    };
  }
  return out;
}

/** Same-shape write of the public courier part that also deletes any legacy credentials there. */
function publicCourierWrite(publicCourier: PublicCourierSettings): Rec {
  return {
    courier: {
      ...publicCourier,
      postex: FieldValue.delete(),
      leopards: FieldValue.delete(),
      trax: FieldValue.delete(),
    },
  };
}

/**
 * Saves courier settings: credentials encrypted into the server-only doc, the public doc keeps
 * only provider/flags (legacy credentials there are deleted). Both writes are one atomic batch.
 * Throws a user-readable Error on invalid input or missing SECRETS_ENCRYPTION_KEY.
 */
export async function saveCourierSettings(store: DocumentReference, input: CourierSettingsInput, actorUid: string): Promise<void> {
  const loaded = await loadCourierSettings(store);
  const { publicCourier, credentials } = resolveCourierSave(input, loaded.credentials);
  const encrypted = encryptCredentials(credentials); // throws before any write if the key is missing

  const batch = store.firestore.batch();
  batch.set(privateCourierRef(store), { ...encrypted, updatedAt: Date.now(), updatedBy: actorUid });
  batch.set(publicShippingRef(store), publicCourierWrite(publicCourier), { merge: true });
  await batch.commit();
}

/**
 * One-time move of legacy public credentials into the private doc (used by the migration
 * script). Returns what it found; writes only when `apply` is true and something is there.
 */
export async function migrateLegacyCourierCredentials(
  store: DocumentReference,
  apply: boolean
): Promise<{ legacy: boolean; migrated: boolean }> {
  const loaded = await loadCourierSettings(store);
  if (!loaded.legacyPublic) return { legacy: false, migrated: false };
  if (!apply) return { legacy: true, migrated: false };
  const encrypted = encryptCredentials(loaded.credentials);
  const batch = store.firestore.batch();
  batch.set(privateCourierRef(store), { ...encrypted, updatedAt: Date.now(), updatedBy: "migration" });
  batch.set(publicShippingRef(store), publicCourierWrite(loaded.publicCourier), { merge: true });
  await batch.commit();
  return { legacy: true, migrated: true };
}
