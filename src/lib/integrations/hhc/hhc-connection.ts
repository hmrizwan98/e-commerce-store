import "server-only";
import type { DocumentReference } from "firebase-admin/firestore";
import { decryptSecret, encryptSecret, isEncryptedSecret, isSecretBoxConfigured, secretHint } from "@/lib/secrets/secret-box";
import { HhcApiError, HhcClient, type FetchLike } from "./hhc-client";

/**
 * Per-store HHC connection in the server-only stores/{id}/privateSettings/hhc doc. The app key
 * is AES-256-GCM encrypted (SECRETS_ENCRYPTION_KEY) and never leaves the server; the admin sees
 * only a hint. Functions take the store's DocumentReference resolved on the server.
 */

const ref = (store: DocumentReference) => store.collection("privateSettings").doc("hhc");

export interface HhcConnectionView {
  connected: boolean;
  keyHint: string | null;
  websiteUrl: string;
  appName: string;
  connectedAt: number | null;
  /** Saved key can't be decrypted (server key changed) - reconnect needed. */
  unreadable: boolean;
  encryptionReady: boolean;
}

interface Stored {
  appKey?: string;
  websiteUrl?: string;
  appName?: string;
  connectedAt?: number;
  connectedBy?: string;
}

export async function getHhcConnectionView(store: DocumentReference): Promise<HhcConnectionView> {
  const data = ((await ref(store).get()).data() ?? {}) as Stored;
  let key: string | undefined;
  let unreadable = false;
  if (isEncryptedSecret(data.appKey)) {
    try {
      key = decryptSecret(data.appKey);
    } catch {
      unreadable = true;
    }
  }
  return {
    connected: Boolean(key),
    keyHint: secretHint(key),
    websiteUrl: data.websiteUrl ?? "",
    appName: data.appName ?? "",
    connectedAt: data.connectedAt ?? null,
    unreadable,
    encryptionReady: isSecretBoxConfigured(),
  };
}

/** API client for this store, or null when HHC isn't connected (or the key can't be read). */
export async function getHhcClient(store: DocumentReference, fetchImpl?: FetchLike): Promise<HhcClient | null> {
  const data = ((await ref(store).get()).data() ?? {}) as Stored;
  if (!isEncryptedSecret(data.appKey)) return null;
  try {
    return new HhcClient(decryptSecret(data.appKey), fetchImpl);
  } catch {
    return null;
  }
}

function normalizeWebsiteUrl(url: string): string {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    throw new HhcApiError("Enter your store's website address, e.g. https://mystore.com", 400);
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new HhcApiError("Website address must start with https://", 400);
  return `${u.protocol}//${u.host}`;
}

/**
 * Verifies the key with HHC and saves it. HHC marks a key "used" after its first successful
 * verification and then answers 403 - so on 403 we check whether the key already works for API
 * calls (e.g. the same key re-entered on this store) before giving up.
 */
export async function connectHhc(
  store: DocumentReference,
  input: { appKey: string; websiteUrl: string },
  actorUid: string,
  fetchImpl?: FetchLike
): Promise<HhcConnectionView> {
  const appKey = typeof input.appKey === "string" ? input.appKey.trim() : "";
  if (!appKey) throw new HhcApiError("Paste your HHC app key.", 400);
  if (appKey.length > 500 || /\s/.test(appKey)) throw new HhcApiError("That doesn't look like an HHC app key.", 400);
  const websiteUrl = normalizeWebsiteUrl(input.websiteUrl);
  const encrypted = encryptSecret(appKey); // fails before any HHC call if the server key is missing

  const client = new HhcClient(appKey, fetchImpl);
  let appName = "";
  try {
    appName = (await client.verifyAppKey(websiteUrl)).appName;
  } catch (err) {
    if (!(err instanceof HhcApiError) || err.status !== 403) throw err;
    try {
      await client.ping();
    } catch {
      throw new HhcApiError(
        "HHC rejected this app key. Check you copied it fully, that it was created for this website address, and that it isn't used by another website.",
        403
      );
    }
  }

  await ref(store).set({ appKey: encrypted, websiteUrl, appName, connectedAt: Date.now(), connectedBy: actorUid });
  return getHhcConnectionView(store);
}

export async function disconnectHhc(store: DocumentReference): Promise<void> {
  await ref(store).delete();
}
