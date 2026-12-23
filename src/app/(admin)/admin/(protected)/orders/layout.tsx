import React from "react";
import { requireEcommerceAdminSection } from "@/lib/store-mode/admin-guard";

/** Online stores only - catalogue websites have no orders, customers, finance, stock or dropshipping. */
export default async function EcommerceOnlySectionLayout({ children }: { children: React.ReactNode }) {
  await requireEcommerceAdminSection();
  return <>{children}</>;
}
