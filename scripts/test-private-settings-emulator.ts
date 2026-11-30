/**
 * Credential storage against the LOCAL Firestore emulator only (writes data):
 * courier keys + Meta CAPI token end up encrypted in privateSettings, never in the public
 * siteSettings docs; legacy stores keep working; the migration moves them; other stores untouched.
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8086 npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-private-settings-emulator.ts
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host || !/^(127\.0\.0\.1|localhost):\d+$/.test(host)) {
  console.error("REFUSING TO RUN: set FIRESTORE_EMULATOR_HOST to a local emulator (127.0.0.1:<port>). This test writes data.");
  process.exit(1);
}
process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");

import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import {
  getCourierSettingsView,
  loadCourierSettings,
  migrateLegacyCourierCredentials,
  saveCourierSettings,
} from "../src/lib/courier/courier-credentials";
import { getMetaCapiTokenView, loadMetaCapiToken, metaCapiTokenWrites, migrateLegacyMetaCapiToken } from "../src/lib/analytics/meta-capi-token";

let db: Firestore;
const run = Date.now().toString(36);
const store = (id: string) => db.collection("stores").doc(`${id}-${run}`);
const SECRETS = ["PX-LEGACY-TOKEN", "LK-LEGACY-KEY", "LP-LEGACY-PASS", "META-LEGACY-TOKEN", "NEW-PX-TOKEN-9999", "META-NEW-TOKEN-7777"];

async function dump(ref: FirebaseFirestore.DocumentReference) {
  const docs = await Promise.all(
    ["siteSettings/shipping", "siteSettings/analytics", "privateSettings/courier", "privateSettings/analytics"].map((p) => ref.firestore.doc(`${ref.path}/${p}`).get())
  );
  const [pubShip, pubAna, privCourier, privAna] = docs.map((d) => d.data() ?? {});
  return { pubShip, pubAna, privCourier, privAna, publicJson: JSON.stringify([pubShip, pubAna]), privateJson: JSON.stringify([privCourier, privAna]) };
}

async function seedLegacy(ref: FirebaseFirestore.DocumentReference) {
  await ref.set({ name: "Legacy store" });
  await ref.collection("siteSettings").doc("shipping").set({
    flatRate: 250,
    freeShippingThreshold: 5000,
    courier: {
      provider: "leopards",
      autoBookOnShip: true,
      autoTrackEnabled: false,
      postex: { apiToken: "PX-LEGACY-TOKEN", pickupAddress: "Shop 4", originCity: "Karachi" },
      leopards: { apiKey: "LK-LEGACY-KEY", apiPassword: "LP-LEGACY-PASS", originCity: "Lahore" },
    },
  });
  await ref.collection("siteSettings").doc("analytics").set({
    integrations: { metaPixelId: "PIXEL-1", metaConversionApiToken: "META-LEGACY-TOKEN" },
    alerts: { trafficSpikePercent: 50, salesSpikePercent: 50, conversionDropPercent: 20 },
  });
}

before(() => {
  if (!getApps().length) initializeApp({ projectId: "demo-p0" });
  db = getFirestore();
});

test("legacy store keeps working before migration (credentials read from the old place)", async () => {
  const ref = store("legacy-read");
  await seedLegacy(ref);
  const loaded = await loadCourierSettings(ref);
  assert.equal(loaded.legacyPublic, true);
  assert.equal(loaded.publicCourier.provider, "leopards");
  assert.equal(loaded.credentials.leopards?.apiKey, "LK-LEGACY-KEY");
  assert.equal(loaded.credentials.postex?.apiToken, "PX-LEGACY-TOKEN");
  assert.equal((await loadMetaCapiToken(ref)).token, "META-LEGACY-TOKEN");
  const view = await getCourierSettingsView(ref);
  assert.ok(!JSON.stringify(view).includes("LEGACY-KEY") && !JSON.stringify(view).includes("LEGACY-PASS"), "view has hints only");
  assert.equal(view.leopards.keyHint, "••••-KEY");
});

test("saving courier settings moves credentials to encrypted private storage and keeps other shipping fields", async () => {
  const ref = store("save");
  await seedLegacy(ref);
  // Admin re-saves with blank secret fields (keep) and a new PostEx token.
  await saveCourierSettings(ref, { provider: "postex", autoBookOnShip: true, postex: { apiToken: "NEW-PX-TOKEN-9999", pickupAddress: "Shop 5" } }, "admin-1");
  const d = await dump(ref);
  for (const s of SECRETS.filter((s) => s !== "META-LEGACY-TOKEN")) {
    assert.ok(!d.publicJson.includes(s), `public docs must not contain ${s}`);
    assert.ok(!d.privateJson.includes(s), `private doc stores ${s} only encrypted`);
  }
  assert.deepEqual(d.pubShip.courier, { provider: "postex", autoBookOnShip: true, autoTrackEnabled: true });
  assert.equal(d.pubShip.flatRate, 250);
  assert.equal(d.pubShip.freeShippingThreshold, 5000);
  assert.equal(d.privCourier.updatedBy, "admin-1");
  const loaded = await loadCourierSettings(ref);
  assert.equal(loaded.legacyPublic, false);
  assert.deepEqual(loaded.credentials.postex, { apiToken: "NEW-PX-TOKEN-9999", pickupAddress: "Shop 5", originCity: "Karachi" });
  assert.deepEqual(loaded.credentials.leopards, { apiKey: "LK-LEGACY-KEY", apiPassword: "LP-LEGACY-PASS", originCity: "Lahore" });
});

test("'Self-managed' removes saved credentials; an invalid save writes nothing", async () => {
  const ref = store("none");
  await seedLegacy(ref);
  await assert.rejects(saveCourierSettings(ref, { provider: "leopards", leopards: { apiKey: "x".repeat(600) } }, "a"), /too long/);
  assert.equal((await dump(ref)).pubShip.courier.leopards.apiKey, "LK-LEGACY-KEY", "failed save changed nothing");
  await saveCourierSettings(ref, { provider: "none" }, "a");
  const d = await dump(ref);
  assert.deepEqual(d.pubShip.courier, { provider: "none", autoBookOnShip: false, autoTrackEnabled: true });
  assert.deepEqual((await loadCourierSettings(ref)).credentials, {});
});

test("missing SECRETS_ENCRYPTION_KEY: courier save refused before any write", async () => {
  const ref = store("nokey");
  await seedLegacy(ref);
  const key = process.env.SECRETS_ENCRYPTION_KEY;
  delete process.env.SECRETS_ENCRYPTION_KEY;
  try {
    await assert.rejects(saveCourierSettings(ref, { provider: "leopards" }, "a"), /SECRETS_ENCRYPTION_KEY/);
    assert.equal((await dump(ref)).pubShip.courier.leopards.apiKey, "LK-LEGACY-KEY");
    assert.equal((await ref.collection("privateSettings").doc("courier").get()).exists, false);
    // Analytics IDs can still be saved without the key (token left untouched).
    const write = await metaCapiTokenWrites(ref, {}, "a");
    const b = db.batch();
    write(b);
    await b.commit();
    assert.equal((await dump(ref)).pubAna.integrations.metaConversionApiToken, "META-LEGACY-TOKEN");
  } finally {
    process.env.SECRETS_ENCRYPTION_KEY = key;
  }
});

test("Meta CAPI token: blank keeps, new value replaces, clear removes; public copy always deleted", async () => {
  const ref = store("meta");
  await seedLegacy(ref);
  const commit = async (input: { token?: string; clear?: boolean }) => {
    const write = await metaCapiTokenWrites(ref, input, "admin-2");
    const b = db.batch();
    // Same order as the server action: public write first, then token writes on the same doc.
    b.set(ref.collection("siteSettings").doc("analytics"), { integrations: { metaPixelId: "PIXEL-2" } }, { merge: true });
    write(b);
    await b.commit();
  };
  await commit({});
  let d = await dump(ref);
  assert.ok(!d.publicJson.includes("META-LEGACY-TOKEN"));
  assert.ok(!d.privateJson.includes("META-LEGACY-TOKEN"));
  assert.equal(d.pubAna.integrations.metaPixelId, "PIXEL-2");
  assert.equal((await loadMetaCapiToken(ref)).token, "META-LEGACY-TOKEN");
  await commit({ token: "META-NEW-TOKEN-7777" });
  assert.equal((await getMetaCapiTokenView(ref)).hint, "••••7777");
  await commit({ clear: true });
  assert.equal((await loadMetaCapiToken(ref)).token, undefined);
  d = await dump(ref);
  assert.equal(d.privAna.metaConversionApiToken, undefined);
});

test("value encrypted with another key is reported unreadable, never returned", async () => {
  const ref = store("rotated");
  await ref.set({ name: "x" });
  await ref.collection("siteSettings").doc("shipping").set({ flatRate: 0, courier: { provider: "postex" } });
  await saveCourierSettings(ref, { provider: "postex", postex: { apiToken: "NEW-PX-TOKEN-9999" } }, "a");
  const key = process.env.SECRETS_ENCRYPTION_KEY;
  process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  try {
    const view = await getCourierSettingsView(ref);
    assert.equal(view.unreadable, true);
    assert.equal(view.postex.tokenHint, null);
    await assert.rejects(saveCourierSettings(ref, { provider: "postex" }, "a"), /PostEx API token/);
  } finally {
    process.env.SECRETS_ENCRYPTION_KEY = key;
  }
});

test("migration: dry run writes nothing; apply moves legacy credentials; other stores untouched", async () => {
  const legacy = store("mig");
  const clean = store("mig-clean");
  await seedLegacy(legacy);
  await clean.set({ name: "Clean" });
  await clean.collection("siteSettings").doc("shipping").set({ flatRate: 99, courier: { provider: "none" } });
  const before = await dump(legacy);
  const cleanBefore = await dump(clean);

  assert.deepEqual(await migrateLegacyCourierCredentials(legacy, false), { legacy: true, migrated: false });
  assert.deepEqual(await migrateLegacyMetaCapiToken(legacy, false), { legacy: true, migrated: false });
  assert.deepEqual(await dump(legacy), before, "dry run changed nothing");

  assert.deepEqual(await migrateLegacyCourierCredentials(legacy, true), { legacy: true, migrated: true });
  assert.deepEqual(await migrateLegacyMetaCapiToken(legacy, true), { legacy: true, migrated: true });
  const after = await dump(legacy);
  for (const s of SECRETS) assert.ok(!after.publicJson.includes(s) && !after.privateJson.includes(s), s);
  assert.deepEqual(after.pubShip.courier, { provider: "leopards", autoBookOnShip: true, autoTrackEnabled: false }, "public flags kept");
  const loaded = await loadCourierSettings(legacy);
  assert.equal(loaded.credentials.leopards?.apiPassword, "LP-LEGACY-PASS");
  assert.equal(loaded.credentials.postex?.pickupAddress, "Shop 4");
  assert.equal((await loadMetaCapiToken(legacy)).token, "META-LEGACY-TOKEN");

  // Idempotent: a second run finds nothing.
  assert.deepEqual(await migrateLegacyCourierCredentials(legacy, true), { legacy: false, migrated: false });
  assert.deepEqual(await migrateLegacyCourierCredentials(clean, true), { legacy: false, migrated: false });
  assert.deepEqual(await dump(clean), cleanBefore, "store without legacy credentials untouched");
});
