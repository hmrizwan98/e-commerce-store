import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Encryption for per-store third-party credentials (courier API keys, Meta CAPI token,
 * supplier app keys). AES-256-GCM: a tampered or wrong-key value fails to decrypt instead of
 * returning garbage.
 *
 * Key: SECRETS_ENCRYPTION_KEY = 32 random bytes, base64 (generate with
 * `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`).
 * Server-only env var. Changing it makes every saved credential unreadable (stores must
 * re-enter them), so set it once per environment and keep it.
 *
 * Stored format: "enc:v1:<iv>:<tag>:<ciphertext>" (base64 parts). The version lets a future
 * key rotation tell old values apart.
 */

const PREFIX = "enc:v1:";
const KEY_ENV = "SECRETS_ENCRYPTION_KEY";

export class SecretBoxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecretBoxError";
  }
}

function loadKey(): Buffer {
  const raw = process.env[KEY_ENV]?.trim();
  if (!raw) {
    throw new SecretBoxError(
      `${KEY_ENV} is not set on the server, so credentials can't be saved securely. Ask the platform administrator to add it.`
    );
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new SecretBoxError(`${KEY_ENV} must be 32 bytes encoded as base64.`);
  }
  return key;
}

export function isSecretBoxConfigured(): boolean {
  try {
    loadKey();
    return true;
  } catch {
    return false;
  }
}

export function isEncryptedSecret(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(PREFIX);
}

export function encryptSecret(plain: string): string {
  if (typeof plain !== "string" || plain.length === 0) throw new SecretBoxError("Nothing to encrypt.");
  const key = loadKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${ct.toString("base64")}`;
}

/** Throws SecretBoxError when the value is malformed, tampered with, or was encrypted with another key. */
export function decryptSecret(stored: string): string {
  if (!isEncryptedSecret(stored)) throw new SecretBoxError("Value is not an encrypted secret.");
  const parts = stored.slice(PREFIX.length).split(":");
  if (parts.length !== 3) throw new SecretBoxError("Encrypted secret is malformed.");
  const [iv, tag, ct] = parts.map((p) => Buffer.from(p, "base64"));
  if (iv.length !== 12 || tag.length !== 16) throw new SecretBoxError("Encrypted secret is malformed.");
  try {
    const decipher = createDecipheriv("aes-256-gcm", loadKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
  } catch (err) {
    if (err instanceof SecretBoxError) throw err;
    throw new SecretBoxError("Saved credential can't be decrypted (wrong key or damaged value) - please re-enter it.");
  }
}

/** "••••1234" - enough for an admin to recognise which key is saved, never the key itself. */
export function secretHint(plain: string | undefined | null): string | null {
  if (!plain) return null;
  return plain.length <= 8 ? "••••" : `••••${plain.slice(-4)}`;
}
