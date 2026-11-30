/**
 * One-time move of legacy PLAINTEXT credentials out of the storefront-readable
 * stores/{id}/siteSettings docs into the server-only, encrypted privateSettings docs:
 *   - siteSettings/shipping.courier.{postex,leopards,trax}  ->  privateSettings/courier
 *   - siteSettings/analytics.integrations.metaConversionApiToken  ->  privateSettings/analytics
 *
 * DRY RUN by default: prints which stores still have legacy credentials (never the values)
 * and writes nothing. Writes only with --apply AND --project <id> matching the target.
 *
 * SECRETS_ENCRYPTION_KEY must be the SAME value the deployed app uses (Vercel env), otherwise
 * the app can't decrypt what this writes.
 *
 *   npx tsx --require ./scripts/stub-server-only.cjs scripts/migrate-private-settings.ts
 *   npx tsx --require ./scripts/stub-server-only.cjs scripts/migrate-private-settings.ts --apply --project <firebase-project-id>
 *
 * Emulator: set FIRESTORE_EMULATOR_HOST + GCLOUD_PROJECT=demo-... (no credentials needed).
 */
import dotenv from "dotenv";
import { cert, initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { migrateLegacyCourierCredentials } from "../src/lib/courier/courier-credentials";
import { migrateLegacyMetaCapiToken } from "../src/lib/analytics/meta-capi-token";
import { isSecretBoxConfigured } from "../src/lib/secrets/secret-box";

dotenv.config({ path: ".env.local" });

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const confirmProject = args[args.indexOf("--project") + 1];
const emulator = process.env.FIRESTORE_EMULATOR_HOST;

const projectId = emulator ? process.env.GCLOUD_PROJECT : process.env.FIREBASE_PROJECT_ID;
if (!projectId) {
  console.error("No project: set FIREBASE_PROJECT_ID (.env.local) or GCLOUD_PROJECT with the emulator.");
  process.exit(1);
}
if (apply && (!args.includes("--project") || confirmProject !== projectId)) {
  console.error(`REFUSING: --apply needs --project ${projectId} to confirm the target.`);
  process.exit(1);
}
if (apply && !isSecretBoxConfigured()) {
  console.error("REFUSING: SECRETS_ENCRYPTION_KEY is missing/invalid - set the same value the app uses.");
  process.exit(1);
}

if (!getApps().length) {
  if (emulator) {
    initializeApp({ projectId });
  } else {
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
  let courierLegacy = 0, courierMoved = 0, metaLegacy = 0, metaMoved = 0, failed = 0;
  for (const store of stores.docs) {
    try {
      const c = await migrateLegacyCourierCredentials(store.ref, apply);
      const m = await migrateLegacyMetaCapiToken(store.ref, apply);
      if (c.legacy) courierLegacy++;
      if (c.migrated) courierMoved++;
      if (m.legacy) metaLegacy++;
      if (m.migrated) metaMoved++;
      if (c.legacy || m.legacy) {
        const what = [c.legacy && "courier keys", m.legacy && "Meta CAPI token"].filter(Boolean).join(" + ");
        console.log(`  ${store.id}: ${what} ${apply ? "moved" : "still public"}`);
      }
    } catch (err) {
      failed++;
      console.error(`  ${store.id}: FAILED - ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  console.log(
    `Done. Courier: ${courierLegacy} public${apply ? `, ${courierMoved} moved` : ""}. Meta CAPI: ${metaLegacy} public${apply ? `, ${metaMoved} moved` : ""}. Failed: ${failed}.`
  );
  if (!apply && (courierLegacy || metaLegacy)) console.log("Nothing was written. Re-run with --apply --project <id> after approval.");
  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
