import React from "react";
import { getPlatformEmailSettingsAction } from "../actions";
import PlatformSettingsClient from "./PlatformSettingsClient";
import ClearCacheButton from "../ClearCacheButton";

export const dynamic = "force-dynamic";

export default async function PlatformSettingsPage() {
  const email = await getPlatformEmailSettingsAction();

  return (
    <div className="max-w-xl">
      <h1 className="text-xl font-bold mb-1">Platform Settings</h1>
      <p className="text-sm text-neutral-500 mb-6">
        Configuration used platform-wide - not tied to any individual store.
      </p>
      <PlatformSettingsClient initialEmail={email} />
      <div className="mt-6 p-6 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-3">
        <h2 className="text-base font-semibold">Storefront cache</h2>
        <p className="text-xs text-neutral-500">
          Store pages are cached for up to 1 week so visitors don&apos;t use up the database quota. Every save in a
          Store Admin clears that store&apos;s cache automatically. Clear it here only after editing data directly in
          the Firebase console, or if storefronts look out of date. To clear a single store, use the button on that
          store&apos;s page.
        </p>
        <ClearCacheButton />
      </div>
    </div>
  );
}
