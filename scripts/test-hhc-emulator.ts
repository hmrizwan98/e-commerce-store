/**
 * HHC Dropshipping against the LOCAL Firestore emulator only (writes data), HHC API mocked:
 * app key stored encrypted + server-only, "already used" keys accepted only when they work,
 * import claims stop double imports, deleted products can be re-imported.
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8086 npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-hhc-emulator.ts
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
import { connectHhc, disconnectHhc, getHhcClient, getHhcConnectionView } from "../src/lib/integrations/hhc/hhc-connection";
import { claimHhcImport, completeHhcImport, getImportedHhcIds, releaseHhcClaim } from "../src/lib/integrations/hhc/hhc-import";
import type { FetchLike } from "../src/lib/integrations/hhc/hhc-client";

let db: Firestore;
const run = Date.now().toString(36);
const store = (id: string) => db.collection("stores").doc(`hhc-${id}-${run}`);
const KEY = "HHC-APP-KEY-SECRET-9876";

function fakeHhc(script: Record<string, number>): { impl: FetchLike; calls: string[] } {
  const calls: string[] = [];
  const impl: FetchLike = async (url) => {
    const path = new URL(url).pathname.replace("/api/dropshipper/open/", "");
    calls.push(path);
    const status = script[path] ?? 200;
    const body = path === "verify_app_key" && status === 201 ? { success: true, app_name: "My Shop App" } : { success: status < 300, data: [] };
    return new Response(JSON.stringify(body), { status });
  };
  return { impl, calls };
}

before(() => {
  if (!getApps().length) initializeApp({ projectId: "demo-p0" });
  db = getFirestore();
});

test("connect: verified key saved encrypted in privateSettings; view shows a hint only", async () => {
  const s = store("connect");
  const hhc = fakeHhc({ verify_app_key: 201 });
  const view = await connectHhc(s, { appKey: KEY, websiteUrl: "https://myshop.test/some/page" }, "admin-1", hhc.impl);
  assert.deepEqual(hhc.calls, ["verify_app_key"]);
  assert.equal(view.connected, true);
  assert.equal(view.keyHint, "••••9876");
  assert.equal(view.websiteUrl, "https://myshop.test", "normalised to the origin");
  assert.equal(view.appName, "My Shop App");
  assert.ok(!JSON.stringify(view).includes(KEY));
  const raw = (await s.collection("privateSettings").doc("hhc").get()).data()!;
  assert.ok(!JSON.stringify(raw).includes(KEY), "stored encrypted");
  assert.equal(raw.connectedBy, "admin-1");
  assert.ok(await getHhcClient(s), "server can build a client");
});

test("connect: 'already used' key (403) accepted only when it works for API calls", async () => {
  const ok = store("reused-ok");
  const a = fakeHhc({ verify_app_key: 403, businessProfiles: 200 });
  assert.equal((await connectHhc(ok, { appKey: KEY, websiteUrl: "https://shop.test" }, "a", a.impl)).connected, true);
  assert.deepEqual(a.calls, ["verify_app_key", "businessProfiles"]);

  const bad = store("reused-bad");
  const b = fakeHhc({ verify_app_key: 403, businessProfiles: 403 });
  await assert.rejects(connectHhc(bad, { appKey: KEY, websiteUrl: "https://shop.test" }, "a", b.impl), /rejected this app key/);
  assert.equal((await bad.collection("privateSettings").doc("hhc").get()).exists, false, "nothing saved");

  const down = store("down");
  await assert.rejects(connectHhc(down, { appKey: KEY, websiteUrl: "https://shop.test" }, "a", fakeHhc({ verify_app_key: 503 }).impl), /not responding/);
  assert.equal((await down.collection("privateSettings").doc("hhc").get()).exists, false);
});

test("connect: input validation and missing encryption key - no HHC call, nothing saved", async () => {
  const s = store("invalid");
  const hhc = fakeHhc({});
  await assert.rejects(connectHhc(s, { appKey: "", websiteUrl: "https://a.test" }, "a", hhc.impl), /Paste your HHC app key/);
  await assert.rejects(connectHhc(s, { appKey: "has space", websiteUrl: "https://a.test" }, "a", hhc.impl), /doesn't look like/);
  await assert.rejects(connectHhc(s, { appKey: KEY, websiteUrl: "not a url" }, "a", hhc.impl), /website address/);
  await assert.rejects(connectHhc(s, { appKey: KEY, websiteUrl: "ftp://a.test" }, "a", hhc.impl), /https/);
  const key = process.env.SECRETS_ENCRYPTION_KEY;
  delete process.env.SECRETS_ENCRYPTION_KEY;
  try {
    await assert.rejects(connectHhc(s, { appKey: KEY, websiteUrl: "https://a.test" }, "a", hhc.impl), /SECRETS_ENCRYPTION_KEY/);
  } finally {
    process.env.SECRETS_ENCRYPTION_KEY = key;
  }
  assert.deepEqual(hhc.calls, []);
  assert.equal((await getHhcConnectionView(s)).connected, false);
});

test("disconnect removes the key; a key encrypted with another server key reads as unreadable", async () => {
  const s = store("disc");
  await connectHhc(s, { appKey: KEY, websiteUrl: "https://shop.test" }, "a", fakeHhc({ verify_app_key: 201 }).impl);
  const key = process.env.SECRETS_ENCRYPTION_KEY;
  process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  try {
    const v = await getHhcConnectionView(s);
    assert.deepEqual([v.connected, v.unreadable], [false, true]);
    assert.equal(await getHhcClient(s), null);
  } finally {
    process.env.SECRETS_ENCRYPTION_KEY = key;
  }
  await disconnectHhc(s);
  assert.equal((await getHhcConnectionView(s)).connected, false);
  assert.equal(await getHhcClient(s), null);
});

test("import claims: no double import; failed import releasable; deleted product re-importable", async () => {
  const s = store("claims");
  await s.set({ name: "x" });
  assert.deepEqual(await claimHhcImport(s, 501, "a"), { ok: true });
  assert.deepEqual(await claimHhcImport(s, 501, "b"), { ok: false, reason: "busy" }, "second click while importing");

  // Concurrent claims: exactly one wins.
  const results = await Promise.all([claimHhcImport(s, 777, "a"), claimHhcImport(s, 777, "b"), claimHhcImport(s, 777, "c")]);
  assert.equal(results.filter((r) => r.ok).length, 1);

  await releaseHhcClaim(s, 501);
  assert.deepEqual(await claimHhcImport(s, 501, "a"), { ok: true }, "released claim can be retried");

  const product = s.collection("products").doc("p501");
  await product.set({ name: "Shirt", isDeleted: false });
  await completeHhcImport(s, {
    provider: "hhc", productId: "p501", hhcProductId: 501, hhcSlug: "shirt", hhcType: "simple", wholesalePrice: 900,
    variations: {}, pricing: { type: "percent", value: 40 }, supplierName: "S", supplierCity: "Karachi", importedAt: 1, importedBy: "a", lastSyncedAt: 1,
  });
  assert.deepEqual(await claimHhcImport(s, 501, "a"), { ok: false, reason: "imported", productId: "p501" });
  assert.deepEqual(await getImportedHhcIds(s, [501, 777, -1]), { 501: "p501" });

  await product.update({ isDeleted: true });
  assert.deepEqual(await claimHhcImport(s, 501, "a"), { ok: true }, "product trashed -> can import again");
  await releaseHhcClaim(s, 501);
  const link = await s.collection("supplierLinks").doc("hhc-501").get();
  assert.equal(link.exists, false, "release removes only an unfinished claim");
});
