/**
 * firestore.rules (local file): privateSettings is unreadable and unwritable from any browser,
 * while the public siteSettings docs keep working as before. Client SDK with emulator mock
 * tokens against the LOCAL emulator only; nothing is deployed.
 *
 * The emulator must load this repo's rules (firebase.json { "firestore": { "rules": "firestore.rules" } }):
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8086 GCLOUD_PROJECT=demo-p0 npx tsx --test scripts/test-private-settings-rules-emulator.ts
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";

const host = process.env.FIRESTORE_EMULATOR_HOST;
const project = process.env.GCLOUD_PROJECT || "demo-p0";
if (!host || !/^(127\.0\.0\.1|localhost):\d+$/.test(host) || project !== "demo-p0") {
  console.error("REFUSING TO RUN: needs FIRESTORE_EMULATOR_HOST=127.0.0.1:<port> and project demo-p0.");
  process.exit(1);
}
const [emuHost, emuPort] = host.split(":");

import { initializeApp, deleteApp, type FirebaseApp } from "firebase/app";
import { connectFirestoreEmulator, doc, getDoc, getFirestore, setDoc, deleteDoc, type Firestore } from "firebase/firestore";

const run = Date.now().toString(36);
const A = `pa-${run}`;
const B = `pb-${run}`;
const apps: FirebaseApp[] = [];

function client(name: string, token?: Record<string, unknown>): Firestore {
  const app = initializeApp({ projectId: "demo-p0", apiKey: "fake" }, `${name}-${run}`);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, emuHost, Number(emuPort), token ? { mockUserToken: { sub: name, ...token } as never } : undefined);
  return db;
}

const adminA = client("adminA", { role: "admin", tenantId: A });
const adminB = client("adminB", { role: "admin", tenantId: B });
const anon = client("anon");

const allowed = async (p: Promise<unknown>) => {
  await p;
  return true;
};
const denied = async (p: Promise<unknown>) => {
  try {
    await p;
    return false;
  } catch (e) {
    return (e as { code?: string }).code === "permission-denied";
  }
};

after(async () => {
  await Promise.all(apps.map((a) => deleteApp(a)));
});

const PRIVATE = ["privateSettings/courier", "privateSettings/analytics", "privateSettings/hhc", "supplierLinks/hhc-501", "productPrivate/p1", "hhcOrders/o1"];

test("nobody can read privateSettings from a browser - not even the store's own admin", async () => {
  for (const p of PRIVATE) {
    assert.equal(await denied(getDoc(doc(anon, `stores/${A}/${p}`))), true, `anon read ${p}`);
    assert.equal(await denied(getDoc(doc(adminA, `stores/${A}/${p}`))), true, `own admin read ${p}`);
    assert.equal(await denied(getDoc(doc(adminB, `stores/${A}/${p}`))), true, `other admin read ${p}`);
  }
});

test("store admins cannot write or delete privateSettings from a browser (server actions only)", async () => {
  for (const p of PRIVATE) {
    assert.equal(await denied(setDoc(doc(adminA, `stores/${A}/${p}`), { apiToken: "x" })), true, `own admin write ${p}`);
    assert.equal(await denied(deleteDoc(doc(adminA, `stores/${A}/${p}`))), true, `own admin delete ${p}`);
    assert.equal(await denied(setDoc(doc(anon, `stores/${A}/${p}`), { apiToken: "x" })), true, `anon write ${p}`);
  }
});

test("public settings readable; browser writes are Super Admin only (saves go through the server)", async () => {
  const superAdmin = client("super", { role: "superadmin" });
  assert.equal(await allowed(setDoc(doc(superAdmin, `stores/${A}/siteSettings/shipping`), { flatRate: 100 })), true);
  assert.equal(await allowed(getDoc(doc(anon, `stores/${A}/siteSettings/shipping`))), true, "storefront still reads settings");
  assert.equal(await denied(setDoc(doc(adminA, `stores/${A}/siteSettings/shipping`), { flatRate: 1 })), true, "own admin via browser");
  assert.equal(await denied(setDoc(doc(adminB, `stores/${A}/siteSettings/shipping`), { flatRate: 1 })), true);
  assert.equal(await denied(setDoc(doc(adminA, `stores/${A}/siteSettings/commission`), { rate: 0 })), true, "commission server-only");
  assert.equal(await denied(setDoc(doc(adminA, `stores/${A}/products/p1`), { name: "Shirt", price: 10 })), true);
  assert.equal(await allowed(getDoc(doc(anon, `stores/${A}/products/p1`))), true, "products still public");
});
