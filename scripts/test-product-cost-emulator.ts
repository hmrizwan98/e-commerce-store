/**
 * Product cost price is private (server-only productPrivate doc), LOCAL emulator only.
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8086 npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-product-cost-emulator.ts
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host || !/^(127\.0\.0\.1|localhost):\d+$/.test(host)) {
  console.error("REFUSING TO RUN: set FIRESTORE_EMULATOR_HOST to a local emulator (127.0.0.1:<port>). This test writes data.");
  process.exit(1);
}
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getProductCost, migrateLegacyProductCost, setProductCost } from "../src/lib/products/private-cost";

let db: Firestore;
const run = Date.now().toString(36);
before(() => {
  if (!getApps().length) initializeApp({ projectId: "demo-p0" });
  db = getFirestore();
});

test("save: cost goes to productPrivate, legacy public copy removed, other fields kept", async () => {
  const store = db.collection("stores").doc(`cost-${run}`);
  const product = store.collection("products").doc("p1");
  await product.set({ name: "Shirt", price: 1500, costPrice: 700 });
  assert.equal(await getProductCost(store, "p1", 700), 700, "legacy fallback");
  await setProductCost(store, "p1", 800);
  const pub = (await product.get()).data()!;
  assert.equal(pub.costPrice, undefined);
  assert.deepEqual([pub.name, pub.price], ["Shirt", 1500]);
  assert.equal(await getProductCost(store, "p1", pub.costPrice), 800);
  await setProductCost(store, "p1", undefined);
  assert.equal(await getProductCost(store, "p1"), undefined, "cleared");
  await setProductCost(store, "p1", -5 as number);
  assert.equal(await getProductCost(store, "p1"), undefined, "invalid value never stored");
});

test("migration: dry run writes nothing; apply moves; a newer private value is never overwritten", async () => {
  const store = db.collection("stores").doc(`cost-mig-${run}`);
  const a = store.collection("products").doc("a");
  const b = store.collection("products").doc("b");
  await a.set({ name: "A", costPrice: 100 });
  await b.set({ name: "B", costPrice: 200 });
  await store.collection("productPrivate").doc("b").set({ costPrice: 250 });
  assert.equal(await migrateLegacyProductCost(store, "a", 100, false), "found");
  assert.equal((await a.get()).data()!.costPrice, 100, "dry run untouched");
  assert.equal(await migrateLegacyProductCost(store, "a", 100, true), "moved");
  assert.equal(await migrateLegacyProductCost(store, "b", 200, true), "moved");
  assert.equal((await a.get()).data()!.costPrice, undefined);
  assert.equal(await getProductCost(store, "a"), 100);
  assert.equal(await getProductCost(store, "b"), 250, "kept the newer private value");
  assert.equal(await migrateLegacyProductCost(store, "a", undefined, true), "none");
});
