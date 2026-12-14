import React from "react";
import { vercelConfigFromEnv } from "@/lib/deployment/providers/vercel";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getStoreById } from "@/lib/firebase/repositories/stores";
import { getRecentActivity } from "@/lib/firebase/repositories/store-activity-logs";
import { getDeploymentMetadataByStoreId } from "@/lib/firebase/repositories/deployment-metadata";
import { getDeploymentLogs } from "@/lib/firebase/repositories/deployment-logs";
import { getPlatformBaseUrl } from "@/lib/platform/base-url";
import { getStoreAdminUrl } from "@/lib/platform/tenant-url";
import { STATUS_BADGE_CLASS } from "@/lib/superadmin/status-badge";
import StoreDetailsTabs from "../../StoreDetailsTabs";
import ClearCacheButton from "../../ClearCacheButton";
import { getStoreCommissionOverview } from "@/lib/finance/commission-service";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";

export const dynamic = "force-dynamic";

export default async function EditStorePage({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string } }) {
  const store = await getStoreById(params.id);
  if (!store) {
    return (
      <div className="p-8 max-w-lg mx-auto text-center space-y-4 bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-sm my-12">
        <div className="w-12 h-12 mx-auto rounded-full bg-amber-100 dark:bg-amber-950/60 flex items-center justify-center text-amber-600 dark:text-amber-400 font-bold text-xl">
          ⚠️
        </div>
        <h1 className="text-xl font-bold text-neutral-900 dark:text-white">Store Not Found</h1>
        <p className="text-sm text-neutral-500">
          This store (ID: <code className="font-mono text-xs">{params.id}</code>) does not exist or has been permanently deleted.
        </p>
        <div className="pt-2">
          <Link
            prefetch={false}
            href={"/stores" as any}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition-colors"
          >
            Back to Store Directory
          </Link>
        </div>
      </div>
    );
  }
  const [activity, deployment, deploymentLogs, commission] = await Promise.all([
    getRecentActivity(store.id, 20),
    getDeploymentMetadataByStoreId(store.id),
    getDeploymentLogs(store.id, 10),
    getStoreCommissionOverview(store.id),
  ]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 rounded-3xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800/80 shadow-sm">
        <div className="space-y-1">
          <Link
            prefetch={false}
            href={"/superadmin/stores" as any}
            className="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-colors mb-1"
          >
            <ArrowLeftIcon className="w-3.5 h-3.5" />
            <span>Back to Store Directory</span>
          </Link>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-extrabold text-neutral-900 dark:text-white tracking-tight">{store.name}</h1>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${STATUS_BADGE_CLASS[store.status]}`}>
              {store.status}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-neutral-500">
            <span>Tenant Slug: {store.slug} • Store ID: {store.id}</span>
            <a
              href={getStoreAdminUrl(store, getPlatformBaseUrl())}
              target="_blank"
              rel="noreferrer"
              className="text-indigo-600 dark:text-indigo-400 hover:underline font-sans font-semibold inline-flex items-center gap-1"
            >
              🔑 Open Store Admin Login ({getStoreAdminUrl(store, getPlatformBaseUrl())})
            </a>
          </div>
        </div>
        <ClearCacheButton storeId={store.id} storeName={store.name} />
      </div>

      <StoreDetailsTabs
        store={store}
        activity={activity}
        deployment={deployment}
        deploymentLogs={deploymentLogs}
        platformBaseUrl={getPlatformBaseUrl()}
        // Whether Vercel domain checks are real (API token + project configured) - a boolean only.
        hostingConnected={vercelConfigFromEnv() !== null}
        commission={commission}
        initialTab={searchParams.tab}
      />
    </div>
  );
}

