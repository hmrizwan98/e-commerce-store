/**
 * Tenant-isolation audit fixes (2026-12), checked against the LOCAL emulator only (demo-p0):
 *  1. Review moderation can't touch another store's review (root `reviews` collection).
 *  2. firestore.rules: a store admin's browser token can't write root `reviews` or read/write
 *     root `users`, while their own store still works.
 *  3. Checkout merges duplicate cart lines (no oversell) and rejects malformed ids.
 *
 * The emulator must load this repo's rules (firebase.json { "firestore": { "rules": "firestore.rules" } }):
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8086 GCLOUD_PROJECT=demo-p0 FIREBASE_PROJECT_ID=demo-p0 \
 *     npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-tenant-isolation-emulator.ts
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";

const host = process.env.FIRESTORE_EMULATOR_HOST;
const project = process.env.GCLOUD_PROJECT || "demo-p0";
if (!host || !/^(127\.0\.0\.1|localhost):\d+$/.test(host) || project !== "demo-p0") {
  console.error("REFUSING TO RUN: needs FIRESTORE_EMULATOR_HOST=127.0.0.1:<port> and project demo-p0.");
  process.exit(1);
}
const [emuHost, emuPort] = host.split(":");
// The emulator ignores credentials; the Admin SDK wrapper only insists they are present.
process.env.FIREBASE_CLIENT_EMAIL ||= "emulator@demo-p0.iam.gserviceaccount.com";
if (!process.env.FIREBASE_PRIVATE_KEY) {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { generateKeyPairSync } = require("node:crypto") as typeof import("node:crypto");
  process.env.FIREBASE_PRIVATE_KEY = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }).toString();
}

const run = Date.now().toString(36);
const A = `ta-${run}`;
const B = `tb-${run}`;

// The server action runs as an admin of store A. `storeMode` is flipped by the catalogue test.
const currentTenant: { id: string; slug: string; storeMode?: "ecommerce" | "catalogue" } = { id: A, slug: A };
const STUBS: Record<string, unknown> = {
  "@/lib/firebase/require-admin": { requireAdmin: async () => ({ uid: "u-a", tenantId: A }) },
  "@/lib/tenant/current": {
    requireCurrentTenant: async () => currentTenant,
    getCurrentTenant: async () => currentTenant,
  },
  "next/headers": {
    headers: () => new Headers({ "x-forwarded-for": `10.9.${run.length}.1` }),
    cookies: () => ({ get: () => undefined }),
  },
  "@vercel/functions": { waitUntil: () => {} },
  "next/cache": { revalidatePath: () => {}, revalidateTag: () => {}, unstable_cache: (fn: unknown) => fn },
};
const loader = Module as unknown as { _load: (...a: unknown[]) => unknown };
const originalLoad = loader._load;
loader._load = function (request: unknown, ...rest: unknown[]) {
  if (typeof request === "string" && request in STUBS) return STUBS[request];
  return originalLoad.call(this, request, ...rest);
};

/* eslint-disable @typescript-eslint/no-var-requires */
const { adminDb } = require("../src/lib/firebase/admin") as typeof import("../src/lib/firebase/admin");
const reviewActions = require("../src/app/(admin)/admin/(protected)/reviews/actions") as typeof import("../src/app/(admin)/admin/(protected)/reviews/actions");
const { mergeOrderLines, createGuestOrder } = require("../src/lib/firebase/repositories/orders") as typeof import("../src/lib/firebase/repositories/orders");
/* eslint-enable @typescript-eslint/no-var-requires */

import { initializeApp, deleteApp, type FirebaseApp } from "firebase/app";
import { connectFirestoreEmulator, doc, getDoc, getFirestore, setDoc, deleteDoc, updateDoc, type Firestore } from "firebase/firestore";

const apps: FirebaseApp[] = [];
function client(name: string, token?: Record<string, unknown>): Firestore {
  const app = initializeApp({ projectId: "demo-p0", apiKey: "fake" }, `${name}-${run}`);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, emuHost, Number(emuPort), token ? { mockUserToken: { sub: name, ...token } as never } : undefined);
  return db;
}
const denied = async (p: Promise<unknown>) => {
  try {
    await p;
    return false;
  } catch (e) {
    return (e as { code?: string }).code === "permission-denied";
  }
};

const db = adminDb();
const rB = `rb-${run}`;
const rA = `ra-${run}`;

after(async () => {
  await Promise.all(apps.map((a) => deleteApp(a)));
  await Promise.all([db.recursiveDelete(db.collection("stores").doc(A)), db.recursiveDelete(db.collection("stores").doc(B))]);
  await Promise.all([rA, rB, `rr-${run}`].map((id) => db.collection("reviews").doc(id).delete()));
  await db.collection("users").doc(`u-${run}`).delete();
});

test("seed two stores", async () => {
  await db.collection("stores").doc(A).collection("products").doc("pA").set({ name: "A product", rating: 0, numberOfReviews: 0 });
  await db.collection("stores").doc(B).collection("products").doc("pB").set({ name: "B product", rating: 5, numberOfReviews: 1 });
  await db.collection("reviews").doc(rB).set({ productId: "pB", status: "approved", rating: 5, comment: "B's review" });
  await db.collection("reviews").doc(rA).set({ productId: "pA", status: "pending", rating: 4, comment: "A's review" });
});

test("store A admin can't delete/approve/reject store B's review via the server action", async () => {
  // Pairing B's review with A's own product (the old bypass) and with B's product - both refused.
  await assert.rejects(reviewActions.deleteReview(rB, "pA"), /Review not found/);
  await assert.rejects(reviewActions.deleteReview(rB, "pB"), /Review not found/);
  await assert.rejects(reviewActions.rejectReview(rB, "pA"), /Review not found/);
  await assert.rejects(reviewActions.approveReview(rB, "pA"), /Review not found/);
  const still = (await db.collection("reviews").doc(rB).get()).data();
  assert.equal(still?.status, "approved", "B's review untouched");
  const pB = (await db.collection("stores").doc(B).collection("products").doc("pB").get()).data();
  assert.equal(pB?.numberOfReviews, 1, "B's product rating untouched");
});

test("store A admin can still moderate its own review", async () => {
  await reviewActions.approveReview(rA, "pA");
  assert.equal((await db.collection("reviews").doc(rA).get()).data()?.status, "approved");
  const pA = (await db.collection("stores").doc(A).collection("products").doc("pA").get()).data();
  assert.equal(pA?.numberOfReviews, 1);
  assert.equal(pA?.rating, 4);
});

test("rules: a store admin's browser token can't write root reviews or touch root users", async () => {
  await db.collection("users").doc(`u-${run}`).set({ email: "someone@example.com" });
  const adminA = client("adminA", { role: "admin", tenantId: A });
  assert.ok(await denied(deleteDoc(doc(adminA, "reviews", rB))), "delete another store's review");
  assert.ok(await denied(updateDoc(doc(adminA, "reviews", rB), { status: "rejected" })), "edit a review");
  assert.ok(await denied(setDoc(doc(adminA, "reviews", `rr-${run}`), { productId: "pB", status: "approved", rating: 1 })), "create a review");
  assert.ok(await denied(getDoc(doc(adminA, "users", `u-${run}`))), "read root users");
  assert.ok(await denied(setDoc(doc(adminA, "users", `u-${run}`), { email: "x" })), "write root users");
  assert.ok(await denied(setDoc(doc(adminA, "stores", B, "products", "pX"), { name: "x" })), "write store B's products");
  // Browser writes are server-only now, even in the admin's own store - incl. finance/orders.
  for (const path of ["products/pA2", "orders/o1", "transactions/t1", "financeReports/f1", "siteSettings/payment", "backupHistory/b1", "orderVerifications/v1", "idempotencyKeys/k1"]) {
    assert.ok(await denied(setDoc(doc(adminA, `stores/${A}/${path}`), { x: 1 })), `own-store browser write ${path}`);
  }
  // Reads unchanged: own admin reads own orders, not another store's; approved reviews public.
  await db.collection("stores").doc(A).collection("orders").doc("o-read").set({ total: 1 });
  await db.collection("stores").doc(B).collection("orders").doc("o-read").set({ total: 1 });
  assert.equal((await getDoc(doc(adminA, `stores/${A}/orders/o-read`))).exists(), true);
  assert.ok(await denied(getDoc(doc(adminA, `stores/${B}/orders/o-read`))), "read store B's orders");
  const anon = client("anon");
  assert.equal((await getDoc(doc(anon, "reviews", rB))).data()?.status, "approved");
  const superA = client("super", { role: "superadmin" });
  await updateDoc(doc(superA, "reviews", rB), { comment: "edited by super admin" });
});

test("checkout merges duplicate cart lines and rejects malformed ids", () => {
  assert.deepEqual(
    mergeOrderLines([
      { productId: "p1", quantity: 2 },
      { productId: "p1", quantity: 3 },
      { productId: "p1", variantId: "v1", quantity: 1 },
      { productId: "p2", quantity: 1 },
      { productId: "p1", variantId: "v1", quantity: 4 },
    ]),
    [
      { productId: "p1", variantId: undefined, quantity: 5 },
      { productId: "p1", variantId: "v1", quantity: 5 },
      { productId: "p2", variantId: undefined, quantity: 1 },
    ]
  );
  assert.throws(() => mergeOrderLines([{ productId: "p1/variants/v1", quantity: 1 }]), /no longer available/);
  assert.throws(() => mergeOrderLines([{ productId: "", quantity: 1 }]), /no longer available/);
  assert.throws(() => mergeOrderLines([{ productId: "p1", quantity: 0 }]), /positive whole number/);
  assert.throws(() => mergeOrderLines([{ productId: "p1", quantity: 1.5 }]), /positive whole number/);
});

test("checkout: the same product sent as two lines deducts stock for both (no oversell)", async () => {
  const products = db.collection("stores").doc(A).collection("products");
  await products.doc("pStock").set({ name: "Stocked", price: 100, stock: 5, trackInventory: true, status: "active", isDeleted: false });
  const order = {
    guestName: "Test Buyer",
    shippingAddress: { fullName: "Test Buyer", phone: "03000000000", line1: "Street 1", city: "Lahore", country: "PK" },
    paymentMethod: "cod",
  } as const;
  // 3 + 3 of a product with 5 in stock: the old code checked each line against 5 and left stock at 2.
  await assert.rejects(
    createGuestOrder({ ...order, items: [{ productId: "pStock", quantity: 3 }, { productId: "pStock", quantity: 3 }] } as never),
    /Only 5 of "Stocked" left/
  );
  assert.equal((await products.doc("pStock").get()).data()?.stock, 5, "nothing deducted on a refused order");
  const placed = await createGuestOrder({ ...order, items: [{ productId: "pStock", quantity: 2 }, { productId: "pStock", quantity: 2 }] } as never);
  assert.equal((await products.doc("pStock").get()).data()?.stock, 1, "both lines deducted");
  const saved = (await db.collection("stores").doc(A).collection("orders").doc(placed.orderId).get()).data();
  assert.equal(saved?.items.length, 1);
  assert.equal(saved?.items[0].quantity, 4);
  assert.equal(saved?.subtotal, 400, "price comes from the database");
});

test("catalogue website: the server refuses orders; switching back to online store allows them", async () => {
  const products = db.collection("stores").doc(A).collection("products");
  await products.doc("pCat").set({ name: "Showcase", price: 100, stock: 9, trackInventory: true, status: "active", isDeleted: false });
  const order = {
    guestName: "Test Buyer",
    shippingAddress: { fullName: "Test Buyer", phone: "03000000000", line1: "Street 1", city: "Lahore", country: "PK" },
    paymentMethod: "cod",
    items: [{ productId: "pCat", quantity: 1 }],
  } as const;
  currentTenant.storeMode = "catalogue";
  try {
    await assert.rejects(createGuestOrder(order as never), /doesn't take online orders/);
    assert.equal((await products.doc("pCat").get()).data()?.stock, 9, "no stock taken");
  } finally {
    currentTenant.storeMode = undefined;
  }
  const placed = await createGuestOrder(order as never);
  assert.ok(placed.orderId, "online store (no storeMode) still takes orders");
});

test("delivery link: opening it (link previews) changes nothing; only the button records it", async () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const route = require("../src/app/api/verify-delivery/route") as typeof import("../src/app/api/verify-delivery/route");
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { NextRequest } = require("next/server") as typeof import("next/server");
  const token = "11111111-2222-3333-4444-" + run.padStart(12, "0").slice(-12);
  const ref = db.collection("stores").doc(A).collection("orders").doc("o-deliv");
  await ref.set({ orderNumber: "ORD-D", deliveryConfirmToken: token });
  // No `store=` in the link (orders have no storeId field) - the store comes from the host.
  const url = `https://shop.example/api/verify-delivery?token=${token}&action=confirm`;

  const page = await route.GET(new NextRequest(url));
  assert.match(await page.text(), /<form method="post">/);
  assert.equal((await ref.get()).data()?.deliveryConfirmedAt, undefined, "GET must not confirm");

  const done = await route.POST(new NextRequest(url, { method: "POST" }));
  assert.match(await done.text(), /Order Confirmed/);
  assert.equal(typeof (await ref.get()).data()?.deliveryConfirmedAt, "number");

  const bad = await route.POST(new NextRequest(`https://shop.example/api/verify-delivery?token=nope&action=confirm`, { method: "POST" }));
  assert.match(await bad.text(), /Invalid Link/);
});
