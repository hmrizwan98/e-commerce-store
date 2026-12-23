"use client";

import React, { createContext, useContext } from "react";
import type { StoreMode } from "@/types/store";

export interface StoreModeValue {
  mode: StoreMode;
  /** Catalogue websites: whether prices are shown (Settings -> General). Always true for online stores. */
  showPrices: boolean;
  /** For the Enquire buttons - only real numbers the merchant entered, never invented. */
  whatsappNumber?: string | null;
  phone?: string | null;
}

const DEFAULT: StoreModeValue = { mode: "ecommerce", showPrices: true };
const StoreModeContext = createContext<StoreModeValue>(DEFAULT);

export const StoreModeProvider: React.FC<{ value?: StoreModeValue; children: React.ReactNode }> = ({ value, children }) => (
  <StoreModeContext.Provider value={value ?? DEFAULT}>{children}</StoreModeContext.Provider>
);

/** Outside a provider (e.g. Super Admin) this is a normal online store. */
export function useStoreMode(): StoreModeValue {
  return useContext(StoreModeContext);
}

export function useIsCatalogue(): boolean {
  return useContext(StoreModeContext).mode === "catalogue";
}
