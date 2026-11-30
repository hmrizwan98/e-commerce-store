/**
 * One-time move of legacy `costPrice` from the publicly readable product docs into the
 * server-only stores/{id}/productPrivate/{productId} docs (see src/lib/products/private-cost.ts).
 *
 * DRY RUN by default (prints counts, writes nothing). Writes only with --apply --project <id>.
 *   npx tsx --require ./scripts/stub-server-only.cjs scripts/migrate-product-costs.ts
 *   npx tsx --require ./scripts/stub-server-only.cjs scripts/migrate-product-costs.ts --apply --project <firebase-project-id>
 * Emulator: FIRESTORE_EMULATOR_HOST + GCLOUD_PROJECT=demo-... (no credentials needed).
 */
import dotenv from "dotenv";
import { cert, initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { migrateLegacyProductCost } from "../src/lib/products/private-cost";

dotenv.config({ path: ".env.local" });

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const projectId = emulator ? process.env.GCLOUD_PROJECT : process.env.FIREBASE_PROJECT_ID;
if (!projectId) {
  console.error("No project: set FIREBASE_PROJECT_ID (.env.local) or GCLOUD_PROJECT with the emulator.");
  process.exit(1);
}
if (apply && (!args.includes("--project") || args[args.indexOf("--project") + 1] !== projectId)) {
  console.error(`REFUSING: --apply needs --project ${projectId} to confirm the target.`);
  process.exit(1);
}
if (!getApps().length) {
  if (emulator) initializeApp({ projectId });
  else {
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
    if (!clientEmail || !privateKey) {
      console.error("Missing Firebase credentials in .env.local");
      process.exit(1);
    }
    initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  }
}

async function main() {
  const db = getFirestore();
  const stores = await db.collection("stores").get();
  console.log(`${apply ? "APPLY" : "DRY RUN"} on project "${projectId}"${emulator ? " (emulator)" : ""} - ${stores.size} stores`);
  let found = 0, moved = 0, failed = 0;
  for (const store of stores.docs) {
    const products = await store.ref.collection("products").get();
    let storeFound = 0;
    for (const p of products.docs) {
      try {
        const r = await migrateLegacyProductCost(store.ref, p.id, p.data().costPrice, apply);
        if (r !== "none") { found++; storeFound++; }
        if (r === "moved") moved++;
      } catch (err) {
        failed++;
        console.error(`  ${store.id}/${p.id}: FAILED - ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (storeFound) console.log(`  ${store.id}: ${storeFound} product(s) with a public cost price${apply ? " - moved" : ""}`);
  }
  console.log(`Done. Public cost prices: ${found}${apply ? `, moved ${moved}` : ""}. Failed: ${failed}.`);
  if (!apply && found) console.log("Nothing was written. Re-run with --apply --project <id> after approval.");
  if (failed) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
