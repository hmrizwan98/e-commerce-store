import React from "react";
import { adminDb } from "@/lib/firebase/admin";
import { requireCurrentTenant } from "@/lib/tenant/current";
import { getHhcConnectionView } from "@/lib/integrations/hhc/hhc-connection";
import { getReliableStorefrontUrl } from "@/lib/platform/tenant-url";
import { getPlatformBaseUrl } from "@/lib/platform/base-url";
import HhcConnectPanel from "./HhcConnectPanel";
import HhcCatalog from "./HhcCatalog";
import HhcOperations from "./HhcOperations";
import { getAllCategoriesForAdmin } from "@/lib/firebase/repositories/categories";

export const dynamic = "force-dynamic";

export default async function AdminDropshippingPage() {
  const tenant = await requireCurrentTenant();
  // Masked view only - the HHC app key never reaches the browser.
  const connection = await getHhcConnectionView(adminDb().collection("stores").doc(tenant.id));
  const storefrontUrl = getReliableStorefrontUrl(tenant, getPlatformBaseUrl());
  const categories = connection.connected
    ? (await getAllCategoriesForAdmin()).map((c) => ({ id: c.id, name: c.name, parentId: c.parentId ?? null }))
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">HHC Dropshipping</h1>
        <p className="text-sm text-neutral-500 mt-1 max-w-3xl">
          Sell products from HHC Dropshipping&apos;s Pakistan-wide suppliers without keeping stock: import them into your
          store with your own price. HHC packs and ships each order with your business name. You need your own approved
          HHC dropshipper account.
        </p>
      </div>
      <HhcConnectPanel initial={connection} defaultWebsiteUrl={storefrontUrl} />
      {connection.connected && <HhcCatalog categories={categories} />}
      {connection.connected && <HhcOperations />}
    </div>
  );
}
