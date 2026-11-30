import "server-only";
import { FieldValue, type DocumentReference, type WriteBatch } from "firebase-admin/firestore";
import { decryptSecret, encryptSecret, isEncryptedSecret, isSecretBoxConfigured, secretHint } from "@/lib/secrets/secret-box";

/**
 * Meta Conversion API access token. Stored encrypted in the server-only
 * stores/{id}/privateSettings/analytics doc - never in siteSettings/analytics, which the
 * storefront can read. Older stores may still have it in plaintext there ("legacy"); it is
 * read as a fallback and removed on the next save / by the migration script.
 */

type Rec = Record<string, unknown>;
const publicRef = (store: DocumentReference) => store.collection("siteSettings").doc("analytics");
const privateRef = (store: DocumentReference) => store.collection("privateSettings").doc("analytics");

export interface MetaCapiTokenView {
  hint: string | null;
  unreadable: boolean;
  legacyPublic: boolean;
  encryptionReady: boolean;
}

export async function loadMetaCapiToken(
  store: DocumentReference
): Promise<{ token?: string; unreadable: boolean; legacyPublic: boolean }> {
  const [pub, priv] = await Promise.all([publicRef(store).get(), privateRef(store).get()]);
  const legacy = ((pub.data() ?? {}) as Rec).integrations as Rec | undefined;
  const legacyToken = typeof legacy?.metaConversionApiToken === "string" && legacy.metaConversionApiToken ? legacy.metaConversionApiToken : undefined;
  const stored = ((priv.data() ?? {}) as Rec).metaConversionApiToken;
  let unreadable = false;
  let token: string | undefined;
  if (isEncryptedSecret(stored)) {
    try {
      token = decryptSecret(stored);
    } catch {
      unreadable = true;
    }
  }
  return { token: token ?? legacyToken, unreadable, legacyPublic: Boolean(legacyToken) };
}

export async function getMetaCapiTokenView(store: DocumentReference): Promise<MetaCapiTokenView> {
  const { token, unreadable, legacyPublic } = await loadMetaCapiToken(store);
  return { hint: secretHint(token), unreadable, legacyPublic, encryptionReady: isSecretBoxConfigured() };
}

/**
 * Builds the writes for a save: `token` replaces the saved token, `clear` removes it, neither
 * keeps it. Any legacy public copy is always deleted. Add the returned writes to a batch.
 */
export async function metaCapiTokenWrites(
  store: DocumentReference,
  input: { token?: string; clear?: boolean },
  actorUid: string
): Promise<(batch: WriteBatch) => void> {
  const typed = typeof input.token === "string" ? input.token.trim() : "";
  if (typed.length > 1000) throw new Error("Meta Conversion API token is too long.");
  // Token untouched and no encryption key on this server: leave the token where it is, so
  // saving the other analytics IDs never fails because of it.
  if (!typed && !input.clear && !isSecretBoxConfigured()) return () => {};
  const existing = await loadMetaCapiToken(store);
  const next = input.clear ? undefined : typed || existing.token;
  const encrypted = next ? encryptSecret(next) : undefined; // throws before any write if the key is missing
  return (batch) => {
    batch.set(
      privateRef(store),
      { metaConversionApiToken: encrypted ?? FieldValue.delete(), updatedAt: Date.now(), updatedBy: actorUid },
      { merge: true }
    );
    batch.set(publicRef(store), { integrations: { metaConversionApiToken: FieldValue.delete() } }, { merge: true });
  };
}

/** One-time move of a legacy public token (migration script). Writes only when `apply`. */
export async function migrateLegacyMetaCapiToken(
  store: DocumentReference,
  apply: boolean
): Promise<{ legacy: boolean; migrated: boolean }> {
  const existing = await loadMetaCapiToken(store);
  if (!existing.legacyPublic) return { legacy: false, migrated: false };
  if (!apply) return { legacy: true, migrated: false };
  const write = await metaCapiTokenWrites(store, {}, "migration");
  const batch = store.firestore.batch();
  write(batch);
  await batch.commit();
  return { legacy: true, migrated: true };
}
