import React from "react";
import { redirectIfCatalogueStore } from "@/lib/store-mode/guards";

/** Product compare has add-to-cart buttons - not on catalogue websites. */
export default async function CompareLayout({ children }: { children: React.ReactNode }) {
  await redirectIfCatalogueStore();
  return <>{children}</>;
}
