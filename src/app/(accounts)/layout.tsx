import React from "react";
import { redirectIfCatalogueStore } from "@/lib/store-mode/guards";
import AccountsLayoutClient from "./AccountsLayoutClient";

/** Wishlist / order pages only exist on online stores - catalogue websites send visitors to the products. */
export default async function AccountsLayout({ children }: { children: React.ReactNode }) {
  await redirectIfCatalogueStore();
  return <AccountsLayoutClient>{children}</AccountsLayoutClient>;
}
