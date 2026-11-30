/**
 * Unit tests (no Firestore): encryption helper, courier settings rules, and that shipping
 * settings handed to pages never contain credentials.
 *   npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-private-settings.ts
 */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { decryptSecret, encryptSecret, isEncryptedSecret, isSecretBoxConfigured, secretHint, SecretBoxError } from "../src/lib/secrets/secret-box";
import { resolveCourierSave, sanitizeShippingSettings, toPublicCourier } from "../src/lib/courier/courier-settings";
import type { ShippingSettings } from "../src/types/site-settings";

const KEY = randomBytes(32).toString("base64");
beforeEach(() => {
  process.env.SECRETS_ENCRYPTION_KEY = KEY;
});

test("secret box: round trip, random IV, prefix", () => {
  const a = encryptSecret("postex-token-123456");
  const b = encryptSecret("postex-token-123456");
  assert.ok(isEncryptedSecret(a));
  assert.notEqual(a, b, "same input must not give the same ciphertext");
  assert.ok(!a.includes("postex-token"), "plaintext must not appear");
  assert.equal(decryptSecret(a), "postex-token-123456");
  assert.equal(decryptSecret(b), "postex-token-123456");
});

test("secret box: tampered value, other key and malformed input are rejected", () => {
  const enc = encryptSecret("secret-value");
  const parts = enc.split(":");
  const ct = Buffer.from(parts[4], "base64");
  ct[0] ^= 1;
  parts[4] = ct.toString("base64");
  assert.throws(() => decryptSecret(parts.join(":")), SecretBoxError);
  assert.throws(() => decryptSecret("enc:v1:abc"), SecretBoxError);
  assert.throws(() => decryptSecret("plain-text"), SecretBoxError);
  process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  assert.throws(() => decryptSecret(enc), SecretBoxError);
});

test("secret box: missing or wrong-size key refuses to encrypt", () => {
  delete process.env.SECRETS_ENCRYPTION_KEY;
  assert.equal(isSecretBoxConfigured(), false);
  assert.throws(() => encryptSecret("x"), /SECRETS_ENCRYPTION_KEY is not set/);
  process.env.SECRETS_ENCRYPTION_KEY = Buffer.from("short").toString("base64");
  assert.equal(isSecretBoxConfigured(), false);
  assert.throws(() => encryptSecret("x"), /32 bytes/);
});

test("secret hint shows only the last 4 characters, nothing for short values", () => {
  assert.equal(secretHint("abcdefgh1234"), "••••1234");
  assert.equal(secretHint("short"), "••••");
  assert.equal(secretHint(undefined), null);
});

test("shipping settings for pages never carry courier credentials", () => {
  const legacy = {
    flatRate: 200,
    courier: {
      provider: "leopards",
      autoBookOnShip: true,
      postex: { apiToken: "PX-SECRET", pickupAddress: "Warehouse 1" },
      leopards: { apiKey: "LK-SECRET", apiPassword: "LP-SECRET", originCity: "Lahore" },
      trax: { apiKey: "TX-SECRET" },
    },
  } as unknown as ShippingSettings;
  const safe = sanitizeShippingSettings(legacy);
  const json = JSON.stringify(safe);
  for (const s of ["PX-SECRET", "LK-SECRET", "LP-SECRET", "TX-SECRET", "Warehouse 1"]) assert.ok(!json.includes(s), s);
  assert.deepEqual(safe.courier, { provider: "leopards", autoBookOnShip: true });
  assert.equal(safe.flatRate, 200);
  assert.deepEqual(sanitizeShippingSettings({ flatRate: 0 }), { flatRate: 0 });
  assert.deepEqual(toPublicCourier({ provider: "evil" }), { provider: "none" });
});

test("courier save: blank credential fields keep the saved values", () => {
  const existing = { postex: { apiToken: "OLD", pickupAddress: "A", originCity: "Karachi" } };
  const r = resolveCourierSave({ provider: "postex", postex: { apiToken: "  ", pickupAddress: "B" } }, existing);
  assert.deepEqual(r.credentials.postex, { apiToken: "OLD", pickupAddress: "B", originCity: "Karachi" });
  assert.deepEqual(r.publicCourier, { provider: "postex", autoBookOnShip: false, autoTrackEnabled: true });
  const r2 = resolveCourierSave({ provider: "postex", postex: { apiToken: " NEW " } }, existing);
  assert.equal(r2.credentials.postex?.apiToken, "NEW");
});

test("courier save: switching provider keeps the other provider's keys; 'none' removes all", () => {
  const existing = { postex: { apiToken: "P" }, leopards: { apiKey: "K", apiPassword: "W" } };
  const r = resolveCourierSave({ provider: "leopards" }, existing);
  assert.equal(r.credentials.postex?.apiToken, "P");
  assert.equal(r.credentials.leopards?.apiKey, "K");
  assert.deepEqual(resolveCourierSave({ provider: "none" }, existing).credentials, {});
});

test("courier save: selected provider must be complete; bad input rejected", () => {
  assert.throws(() => resolveCourierSave({ provider: "postex" }, {}), /PostEx API token/);
  assert.throws(() => resolveCourierSave({ provider: "leopards", leopards: { apiKey: "K" } }, {}), /key and API password/);
  assert.throws(() => resolveCourierSave({ provider: "bad" as never }, {}), /valid courier/);
  assert.throws(() => resolveCourierSave({ provider: "postex", postex: { apiToken: "x".repeat(501) } }, {}), /too long/);
  assert.throws(() => resolveCourierSave({ provider: "postex", postex: { apiToken: 5 as never } }, {}), /must be text/);
});
