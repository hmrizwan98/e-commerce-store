/**
 * Security fix: image deletes (the uploader's "remove" action AND every update/delete action via
 * deleteImagesByUrls) only touch images inside the requesting store's own Cloudinary folder
 * (the Cloudinary account is shared by every store).
 *
 * Run: NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=democloud npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-image-delete-scope.ts
 */
process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ||= "democloud";
import { test } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";

// Stub the action's dependencies: an admin of "store-a", and a cleanup spy.
const deleted: string[][] = [];
let tenantFolder: string | undefined = "store-a";
const STUBS: Record<string, unknown> = {
  "@/lib/firebase/require-admin": { requireAdmin: async () => ({ uid: "u1", tenantId: "A" }) },
  "@/lib/tenant/current": { requireCurrentTenant: async () => ({ id: "A", cloudinaryFolder: tenantFolder }) },
  "./cleanup": { deleteImagesByUrls: async (urls: string[]) => void deleted.push(urls) },
  "./upload-service": { deleteImageFile: async (id: string) => void destroyed.push(id) },
};
const destroyed: string[] = [];
const originalLoad = (Module as unknown as { _load: (...a: unknown[]) => unknown })._load;
(Module as unknown as { _load: (...a: unknown[]) => unknown })._load = function (request: unknown, ...rest: unknown[]) {
  if (typeof request === "string" && request in STUBS) return STUBS[request];
  return originalLoad.call(this, request, ...rest);
};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { isPublicIdInFolder } = require("../src/lib/cloudinary/validation") as typeof import("../src/lib/cloudinary/validation");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { deleteUploadedImageAction } = require("../src/lib/images/actions") as typeof import("../src/lib/images/actions");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const cleanup = require("../src/lib/images/cleanup") as typeof import("../src/lib/images/cleanup");

const url = (publicId: string) => `https://res.cloudinary.com/democloud/image/upload/v123/${publicId}.webp`;

test("isPublicIdInFolder: whole-segment prefix only", () => {
  assert.equal(isPublicIdInFolder("store-a/products/1-x", "store-a"), true);
  assert.equal(isPublicIdInFolder("store-a/fashion/characterPose/abc", "store-a/"), true);
  assert.equal(isPublicIdInFolder("store-ab/products/1-x", "store-a"), false, "sibling store with a longer slug");
  assert.equal(isPublicIdInFolder("store-b/products/1-x", "store-a"), false);
  assert.equal(isPublicIdInFolder("store-a", "store-a"), false, "the folder itself is not an asset");
  assert.equal(isPublicIdInFolder("store-a/../store-b/products/1", "store-a"), false);
  assert.equal(isPublicIdInFolder("store-a//x", "store-a"), false);
  assert.equal(isPublicIdInFolder("store-a/./x", "store-a"), false);
  assert.equal(isPublicIdInFolder("store-a/products/1", ""), false, "a store without a folder can't delete");
  assert.equal(isPublicIdInFolder("store-a/products/1", undefined), false);
  assert.equal(isPublicIdInFolder(null, "store-a"), false);
});

test("deleteUploadedImageAction deletes the store's own image", async () => {
  deleted.length = 0;
  tenantFolder = "store-a";
  await deleteUploadedImageAction(url("store-a/products/1700000000-abc"));
  assert.deepEqual(deleted, [[url("store-a/products/1700000000-abc")]]);
});

test("deleteUploadedImageAction ignores other stores' and foreign images", async () => {
  deleted.length = 0;
  tenantFolder = "store-a";
  for (const u of [
    url("store-b/products/1700000000-abc"),
    url("store-ab/products/1700000000-abc"),
    url("store-a/../store-b/products/1"),
    "https://res.cloudinary.com/othercloud/image/upload/v1/store-a/products/1.webp",
    "https://example.com/store-a/products/1.webp",
    "/images/placeholder.png",
    "",
  ]) {
    await deleteUploadedImageAction(u);
  }
  tenantFolder = undefined;
  await deleteUploadedImageAction(url("store-a/products/1700000000-abc"));
  assert.deepEqual(deleted, [], "no delete call for anything outside the store's own folder");
});

test("deleteImagesByUrls (used by product/category/banner/... actions) deletes only this store's files", async () => {
  tenantFolder = "store-a";
  destroyed.length = 0;
  await cleanup.deleteImagesByUrls([
    url("store-a/products/1-own"),
    url("store-b/products/2-other-store"),
    url("store-ab/products/3-similar-slug"),
    "https://cdn.hhcdropshipping.com/products/4-supplier.jpg",
    "/placeholder.png",
    null,
    undefined,
  ]);
  assert.deepEqual(destroyed, ["store-a/products/1-own"]);
});

test("deleteImagesByUrls deletes nothing when the store can't be resolved", async () => {
  destroyed.length = 0;
  tenantFolder = undefined;
  await cleanup.deleteImagesByUrls([url("store-a/products/1-own")]);
  assert.deepEqual(destroyed, []);
  tenantFolder = "store-a";
  assert.deepEqual(cleanup.ownPublicIds([url("store-a/x/1"), url("store-b/x/1")], "store-a"), ["store-a/x/1"]);
});
