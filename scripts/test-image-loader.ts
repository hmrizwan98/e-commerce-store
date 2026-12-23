/**
 * Global next/image loader: Cloudinary / Pexels resize, nothing goes to Vercel Image Optimization.
 * Run: NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=demo npx tsx --test scripts/test-image-loader.ts
 */
process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "demo";
import { test } from "node:test";
import assert from "node:assert/strict";

/* eslint-disable @typescript-eslint/no-var-requires */
const { default: loader, bucketWidth } = require("../src/lib/images/loader") as typeof import("../src/lib/images/loader");
const CLOUD = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
const base = `https://res.cloudinary.com/${CLOUD}/image/upload`;

test("widths snap to 3 buckets (at most 3 Cloudinary transformations per image)", () => {
  assert.equal(bucketWidth(16), 400);
  assert.equal(bucketWidth(400), 400);
  assert.equal(bucketWidth(640), 800);
  assert.equal(bucketWidth(1080), 1600);
  assert.equal(bucketWidth(3840), 1600);
  const urls = new Set([16, 64, 256, 384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840].map((w) => loader({ src: `${base}/v1/s/a.jpg`, width: w })));
  assert.equal(urls.size, 3);
});

test("cloudinary: replaces safeImageSrc's transformations, keeps trim, folder and version", () => {
  assert.equal(
    loader({ src: `${base}/f_auto,q_auto,dpr_auto,e_trim/v17/stores/chaap-tilak/p1.jpg`, width: 750 }),
    `${base}/f_webp,q_auto,e_trim,c_limit,w_800/v17/stores/chaap-tilak/p1.jpg`
  );
  assert.equal(loader({ src: `${base}/v17/my_store/p1.png`, width: 300 }), `${base}/f_webp,q_auto,c_limit,w_400/v17/my_store/p1.png`);
  // No version: a folder like "my_store" is not mistaken for a transformation.
  assert.equal(loader({ src: `${base}/my_store/p1.png`, width: 300 }), `${base}/f_webp,q_auto,c_limit,w_400/my_store/p1.png`);
});

test("pexels: own free resizing; other images untouched", () => {
  const out = new URL(loader({ src: "https://images.pexels.com/photos/1/pexels-photo-1.jpeg?auto=compress&cs=tinysrgb&w=1200&h=900", width: 640 }));
  assert.equal(out.searchParams.get("w"), "800");
  assert.equal(out.searchParams.get("h"), null);
  const un = new URL(loader({ src: "https://images.unsplash.com/photo-1?w=1200&q=80", width: 300 }));
  assert.equal(un.searchParams.get("w"), "400");
  assert.equal(un.searchParams.get("q"), "80");
  for (const src of ["/placeholder.png", "data:image/png;base64,xx", "https://cdn.example.com/a.jpg", `${base}/v1/logo.svg`, "https://res.cloudinary.com/othercloud/image/upload/v1/a.jpg"]) {
    assert.equal(loader({ src, width: 640 }), src);
  }
});
