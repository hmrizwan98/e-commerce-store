import { redirectIfCatalogueStore } from "@/lib/store-mode/guards";
import { getShippingSettings, getGeneralSettings } from "@/lib/firebase/repositories/site-settings";
import { getActiveThemeConfig } from "@/lib/theme/theme-repository";
import ThemeCartAdapter from "@/components/theme/ThemeCartAdapter";

export const dynamic = "force-dynamic";

const CartPage = async () => {
  // Catalogue websites (showcase, no cart) have no cart/checkout - go to the products instead.
  await redirectIfCatalogueStore();
  const [shipping, general, theme] = await Promise.all([getShippingSettings(), getGeneralSettings(), getActiveThemeConfig()]);

  return (
    <ThemeCartAdapter
      shippingFlatRate={shipping.flatRate}
      freeShippingThreshold={shipping.freeShippingThreshold}
      taxRatePercent={general.taxRatePercent}
      taxInclusive={general.taxInclusive}
      cartSettings={theme.cart}
    />
  );
};

export default CartPage;
