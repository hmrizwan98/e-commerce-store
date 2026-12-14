import React from "react";
import {
  SkeletonDashboardPage,
  SkeletonFormPage,
  SkeletonInboxPage,
  SkeletonInventoryPage,
  SkeletonListPage,
  SkeletonOrderDetailPage,
  SkeletonSettingsPage,
  SkeletonTablePage,
} from "./Skeleton";

const TABLE_SECTIONS = new Set([
  "products",
  "orders",
  "customers",
  "categories",
  "brands",
  "reviews",
  "collections",
  "suppliers",
  "notifications",
  "dropshipping",
]);
const SIDEBAR_FORMS = new Set(["products", "blog-posts", "pages"]);
const NO_THUMB_TABLES = new Set(["orders", "customers", "reviews"]);

/**
 * The skeleton for the admin page a link points to - shown by AdminShell the moment a link is
 * clicked (admin links don't prefetch: that cost ~700 Firestore reads per page view), so the
 * shopper-admin sees the right page shape at once instead of the old page sitting still.
 * Same components as the route's own loading.tsx, so there is no jump when it takes over.
 */
export function skeletonForHref(href: string): React.ReactNode {
  const path = href.split(/[?#]/)[0].replace(/\/+$/, "");
  const parts = path.split("/").filter(Boolean); // ["admin", section, ...]
  const section = parts[1] ?? "";
  const rest = parts.slice(2);

  if (!section || section === "analytics" || section === "finance" || section === "onboarding") {
    return <SkeletonDashboardPage />;
  }
  if (rest[0] === "new" || rest[rest.length - 1] === "edit") {
    return <SkeletonFormPage sidebar={SIDEBAR_FORMS.has(section)} sections={2} />;
  }
  if (section === "orders" && rest.length === 1 && rest[0] !== "export") return <SkeletonOrderDetailPage />;
  if (section === "customers" && rest.length === 1 && rest[0] !== "export") {
    return <SkeletonFormPage sidebar sections={1} />;
  }
  if (section === "inventory") return <SkeletonInventoryPage />;
  if (section === "messages") return <SkeletonInboxPage />;
  if (section === "settings") return <SkeletonSettingsPage />;
  if (TABLE_SECTIONS.has(section) && rest.length === 0) {
    return <SkeletonTablePage thumbs={!NO_THUMB_TABLES.has(section)} />;
  }
  return <SkeletonListPage />;
}
