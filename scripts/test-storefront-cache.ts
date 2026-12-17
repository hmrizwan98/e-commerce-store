/**
 * Storefront data cache (src/lib/cache/*): which pages may use it, which Firestore writes
 * clear which store, and that the write hook clears only AFTER a successful commit.
 *
 * Run: npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-storefront-cache.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";

// next/cache is only usable inside a Next request - record the tags instead.
const revalidated: string[] = [];
const STUBS: Record<string, unknown> = {
  "next/cache": {
    revalidateTag: (tag: string) => void revalidated.push(tag),
    revalidatePath: () => undefined,
    unstable_cache: (fn: unknown) => fn,
  },
};
const originalLoad = (Module as unknown as { _load: (...a: unknown[]) => unknown })._load;
(Module as unknown as { _load: (...a: unknown[]) => unknown })._load = function (request: unknown, ...rest: unknown[]) {
  if (typeof request === "string" && request in STUBS) return STUBS[request];
  return originalLoad.call(this, request, ...rest);
};

const { storeIdForWritePath, adminStoreIdForWritePath, installStorefrontInvalidationHook } = require("../src/lib/cache/write-invalidation");
const { storeCacheTag, adminCacheTag, STOREFRONT_CACHE_TAG, ADMIN_CACHE_TAG, SUPERADMIN_CACHE_TAG, invalidateStoreCache, invalidateAllStoreCaches } = require("../src/lib/cache/cache-tags");
const { getCacheScope, runInCacheScope, markCacheDegraded } = require("../src/lib/cache/cache-scope");

test("content writes map to their store; orders/visitors/analytics/drafts never clear the cache", () => {
  const yes: Record<string, string> = {
    "stores/s1": "s1",
    "stores/s1/products/p1": "s1",
    "stores/s1/products/p1/variants/v1": "s1",
    "stores/s2/categories/c1": "s2",
    "stores/s2/siteSettings/general": "s2",
    "stores/s2/themeSettings/active": "s2",
    "stores/s3/menus/header": "s3",
    "stores/s3/pages/about/sections/x": "s3",
    "stores/s3/homepageSections/h1": "s3",
  };
  for (const [path, id] of Object.entries(yes)) assert.equal(storeIdForWritePath(path), id, path);
  for (const path of [
    "stores/s1/orders/o1",
    "stores/s1/customers/c1",
    "stores/s1/visitors/v1",
    "stores/s1/analyticsEvents/e1",
    "stores/s1/notifications/n1",
    "stores/s1/activeSessions/a1",
    "stores/s1/themeSettings/draft",
    "blogPosts/b1",
    "reviews/r1",
    "rateLimits/x",
    "stores",
  ]) {
    assert.equal(storeIdForWritePath(path), null, path);
  }
});

test("write hook clears each touched store once, only after the commit succeeds", async () => {
  class FakeBatch {
    _ops: { docPath: string }[] = [];
    constructor(private fail = false) {}
    async _commit() {
      if (this.fail) throw new Error("commit failed");
      return "ok";
    }
  }
  const fakeDb = { batch: () => new FakeBatch() } as never;
  installStorefrontInvalidationHook(fakeDb);
  installStorefrontInvalidationHook(fakeDb); // idempotent - must not double-wrap

  revalidated.length = 0;
  const batch = new FakeBatch();
  batch._ops = [
    { docPath: "stores/A/products/p1" },
    { docPath: "stores/A/products/p2" },
    { docPath: "stores/B/menus/header" },
    { docPath: "stores/C/orders/o1" },
  ];
  assert.equal(await batch._commit(), "ok");
  // Storefront: content stores only. Admin cache: also the store whose ORDERS changed.
  assert.deepEqual(
    revalidated.sort(),
    [adminCacheTag("A"), adminCacheTag("B"), adminCacheTag("C"), storeCacheTag("A"), storeCacheTag("B")].sort()
  );

  revalidated.length = 0;
  const failing = new FakeBatch(true);
  failing._ops = [{ docPath: "stores/A/products/p1" }];
  await assert.rejects(() => failing._commit(), /commit failed/);
  assert.deepEqual(revalidated, [], "a failed write must not clear anything");
});

test("tags: per store + one global tag for 'clear all stores'", () => {
  revalidated.length = 0;
  assert.equal(invalidateStoreCache("A"), true);
  assert.equal(invalidateStoreCache(null), false);
  assert.equal(invalidateAllStoreCaches(), true);
  // A storefront clear also clears that store's admin cache (content changed for admins too).
  assert.deepEqual(revalidated, ["store:A", "admin:A", STOREFRONT_CACHE_TAG, ADMIN_CACHE_TAG, SUPERADMIN_CACHE_TAG]);
});

test("admin cache: cleared by catalogue, content, settings, theme draft, orders and customers - not by visits", () => {
  const yes: Record<string, string> = {
    "stores/s1": "s1",
    "stores/s1/products/p1": "s1",
    "stores/s1/products/p1/variants/v1": "s1",
    "stores/s1/orders/o1": "s1",
    "stores/s1/customers/c1": "s1",
    "stores/s1/categories/c1": "s1",
    "stores/s1/siteSettings/general": "s1",
    "stores/s1/themeSettings/draft": "s1",
  };
  for (const [path, id] of Object.entries(yes)) assert.equal(adminStoreIdForWritePath(path), id, path);
  assert.equal(adminStoreIdForWritePath("stores/s1/notifications/n1"), "s1", "bell / new-order poll");
  for (const path of ["stores/s1/visitors/v1", "stores/s1/analyticsEvents/e1", "stores/s1/activeSessions/a1", "reviews/r1", "contactSubmissions/m1", "stores"]) {
    assert.equal(adminStoreIdForWritePath(path), null, path);
  }
});

test("cache scope carries the tenant and the degraded flag, and is isolated per run", async () => {
  assert.equal(getCacheScope(), undefined);
  markCacheDegraded(); // outside a scope: no-op, no throw
  const [a, b] = await Promise.all([
    runInCacheScope({ id: "A" }, async () => {
      await new Promise((r) => setTimeout(r, 5));
      markCacheDegraded();
      return { id: getCacheScope()?.tenant.id, degraded: getCacheScope()?.degraded };
    }),
    runInCacheScope({ id: "B" }, async () => ({ id: getCacheScope()?.tenant.id, degraded: getCacheScope()?.degraded })),
  ]);
  assert.deepEqual(a, { id: "A", degraded: true });
  assert.deepEqual(b, { id: "B", degraded: false });
  assert.equal(getCacheScope(), undefined);
});

test("cart, checkout, account, order tracking, login, API and admin paths always read live", async () => {
  // storefront-cache.ts imports next/headers + tenant code; only the pure path check is needed.
  STUBS["next/headers"] = { headers: () => new Headers(), cookies: () => ({ get: () => undefined }) };
  STUBS["@/lib/tenant/current"] = { getCurrentTenant: async () => null, peekCurrentTenantId: () => null };
  STUBS["@/lib/request-cache"] = { requestMemo: (_k: string, fn: () => unknown) => fn() };
  const { isUncachedStorefrontPath } = require("../src/lib/cache/storefront-cache");
  for (const p of [
    "/cart",
    "/checkout",
    "/checkout/success",
    "/order-tracking",
    "/account",
    "/account-order",
    "/account-billing",
    "/login",
    "/signup",
    "/forgot-pass",
    "/api/anything",
    "/admin/products",
    "/store/zyvora/cart",
    "/cart?x=1",
  ]) {
    assert.equal(isUncachedStorefrontPath(p), true, p);
  }
  for (const p of ["/", "/product/blue-shirt", "/collection", "/category/men", "/search", "/pages/about", "/faq", "/brand/x"]) {
    assert.equal(isUncachedStorefrontPath(p), false, p);
  }
});

test("Super Admin cache: cleared when a store document itself is written, not by store content", async () => {
  class FakeBatch {
    _ops: { docPath: string }[] = [];
    async _commit() {
      return "ok";
    }
  }
  installStorefrontInvalidationHook({ batch: () => new FakeBatch() } as never);
  revalidated.length = 0;
  const content = new FakeBatch();
  content._ops = [{ docPath: "stores/A/orders/o1" }, { docPath: "stores/A/products/p1" }];
  await content._commit();
  assert.ok(!revalidated.includes(SUPERADMIN_CACHE_TAG), "content/order writes leave the Super Admin cache alone");
  revalidated.length = 0;
  const storeDoc = new FakeBatch();
  storeDoc._ops = [{ docPath: "stores/A" }];
  await storeDoc._commit();
  assert.ok(revalidated.includes(SUPERADMIN_CACHE_TAG), "store doc write (name/status) clears it");
});
