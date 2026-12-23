import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./storefront-dark.css";
import "@/styles/index.scss";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import ClientProviders from "./ClientProviders";
import { CurrencyProvider } from "@/lib/currency/CurrencyContext";
import { getActiveTheme, DEFAULT_THEME } from "@/lib/firebase/repositories/themes";
import { getGeneralSettings, DEFAULT_GENERAL_SETTINGS } from "@/lib/firebase/repositories/site-settings";
import { getMenuOrNull } from "@/lib/firebase/repositories/menus";
import { getPageBySlug } from "@/lib/firebase/repositories/pages";
import { themeToCssText } from "@/lib/theme/css-variables";
import { isStoreDark } from "@/lib/theme/dark-mode";
import { poppins } from "@/lib/theme/default-font";
import { getCurrentTenant } from "@/lib/tenant/current";
import { getCustomDomainRedirect } from "@/lib/domains/redirect";
import { isPlatformDomainRequest } from "@/lib/tenant/platform-domain";
import { FRONTSTORE_PREVIEW_HEADER, IS_ADMIN_HOST_HEADER, IS_SUPER_ADMIN_HOST_HEADER, ORIGINAL_PATH_HEADER, REQUEST_PATH_HEADER } from "@/lib/tenant/constants";
import { isUncachedStorefrontPath } from "@/lib/cache/storefront-cache";
import { requestMemo } from "@/lib/request-cache";
import { processCache, STOREFRONT_CACHE_TTL_MS } from "@/lib/process-cache";
import { PLATFORM_SITE_URL } from "@/lib/marketing/site-url";
import type { Theme, FontKey } from "@/types/theme";
import type { GeneralSettings } from "@/types/site-settings";
import type { NavItem } from "@/types/nav";
import { isCatalogueStore } from "@/lib/store-mode/store-mode";
import { StoreModeProvider, type StoreModeValue } from "@/lib/store-mode/StoreModeContext";
import { getWhatsAppSettings } from "@/lib/firebase/repositories/site-settings";

/**
 * Reserved subdomains (e.g. Super Admin) have no tenant to load a theme for -
 * keep the SAME component tree shape either way (just swap which data feeds
 * it) rather than branching into two structurally different <html> trees.
 * Conditionally omitting ClientProviders/theme injection based on a runtime
 * value broke React's reconciliation across a Server Action's RSC re-render
 * (redux's <Provider> crashed with "Cannot read properties of null (reading
 * 'useMemo')") - always rendering the same shape avoids that entirely.
 *
 * A suspended store still resolves to a tenantId (getCurrentTenant() allows
 * that - see current.ts), but getActiveTheme()/getGeneralSettings() go
 * through requireCurrentTenant(), which now throws for a non-active tenant -
 * so a suspended store must short-circuit to the defaults here too, same as
 * "no tenant", plus a `suspended` flag so the page body can be swapped out.
 *
 * Memoized per-request (requestMemo) since generateMetadata() and RootLayout
 * both call this - without it, this ran twice (and each un-memoized
 * getCurrentTenant()/getActiveTheme()/getGeneralSettings() call inside it ran
 * twice again) on every single page in the app.
 */
async function resolveThemeAndSettings(): Promise<{
  tenantId: string | null;
  theme: Theme;
  general: GeneralSettings;
  suspended: boolean;
  headerMenu: NavItem[] | null;
  footerMenu: NavItem[] | null;
  hiddenNavHrefs?: string[];
  storeMode?: StoreModeValue;
}> {
  return requestMemo("theme-and-settings", () => computeThemeAndSettings());
}

async function computeThemeAndSettings(): Promise<{
  tenantId: string | null;
  theme: Theme;
  general: GeneralSettings;
  suspended: boolean;
  headerMenu: NavItem[] | null;
  footerMenu: NavItem[] | null;
  hiddenNavHrefs?: string[];
  storeMode?: StoreModeValue;
}> {
  // Checked BEFORE calling getCurrentTenant() - that function has a
  // local-dev-only "no slug matched -> fall back to the first available
  // store" convenience (see tenant/current.ts) that would otherwise let a
  // request to the Platform's own domain resolve a real tenant, feeding a
  // real theme/tenantId into ClientProviders and defeating every
  // downstream chrome-suppression check. isPlatformDomainRequest() makes
  // "platform domain -> no tenant" a guarantee, not a hope.
  if (isPlatformDomainRequest()) {
    return { tenantId: null, theme: DEFAULT_THEME, general: DEFAULT_GENERAL_SETTINGS, suspended: false, headerMenu: null, footerMenu: null };
  }
  const tenant = await getCurrentTenant();
  if (!tenant) {
    // TEMPORARY (Phase 8A) - a /frontstore/{slug} request names a specific
    // store; if that slug doesn't resolve to a real tenant it must 404, not
    // silently fall through to the "no tenant -> platform marketing site"
    // behavior below (which is correct and must stay unchanged for real
    // platform-domain requests, which never carry this header).
    if (headers().get(FRONTSTORE_PREVIEW_HEADER)) {
      notFound();
    }
    return { tenantId: null, theme: DEFAULT_THEME, general: DEFAULT_GENERAL_SETTINGS, suspended: false, headerMenu: null, footerMenu: null };
  }
  if (tenant.status !== "active") {
    return { tenantId: tenant.id, theme: DEFAULT_THEME, general: DEFAULT_GENERAL_SETTINGS, suspended: true, headerMenu: null, footerMenu: null };
  }
  // Store Admin host: never shows the storefront header/footer, so don't read its menus or the
  // About page, and always read theme/settings fresh (an admin must see their own save at once).
  if (headers().get(IS_ADMIN_HOST_HEADER) === "1") {
    const [theme, general] = await Promise.all([getActiveTheme(), getGeneralSettings()]);
    const storeMode: StoreModeValue = isCatalogueStore(tenant)
      ? { mode: "catalogue", showPrices: general.catalogueShowPrices === true, phone: general.storePhone ?? null }
      : { mode: "ecommerce", showPrices: true };
    return { tenantId: tenant.id, theme, general, suspended: false, headerMenu: null, footerMenu: null, hiddenNavHrefs: [], storeMode };
  }
  // Storefront: this runs for EVERY request incl. each link prefetch. On normal pages these reads
  // come from the per-store data cache (storefront-cache.ts, cleared on every save). Cart,
  // checkout, account and order-tracking read live data, so there just the header/footer chrome
  // is shared across requests for a few seconds (process-cache.ts) instead of ~8 reads each time.
  const loadChrome = () =>
    Promise.all([
      getActiveTheme(),
      getGeneralSettings(),
      getMenuOrNull("header"),
      getMenuOrNull("footer"),
      getPageBySlug("about").catch(() => null),
    ]);
  const onLivePage = isUncachedStorefrontPath(headers().get(REQUEST_PATH_HEADER) ?? "");
  const [theme, general, headerMenu, footerMenu, aboutPage] = onLivePage
    ? await processCache(`layout:${tenant.id}`, STOREFRONT_CACHE_TTL_MS, loadChrome)
    : await loadChrome();
  // No published About page (Store Admin → Pages, slug "about") -> no About links.
  const hiddenNavHrefs = aboutPage ? [] : ["/about"];
  // Catalogue website (showcase, no cart): the Enquire buttons need the store's WhatsApp number.
  // Only read for catalogue stores, and from the per-store cache - online stores read nothing extra.
  let storeMode: StoreModeValue = { mode: "ecommerce", showPrices: true };
  if (isCatalogueStore(tenant)) {
    const whatsapp = await getWhatsAppSettings().catch(() => null);
    storeMode = {
      mode: "catalogue",
      showPrices: general.catalogueShowPrices === true,
      whatsappNumber: whatsapp?.enabled && whatsapp.phoneNumber ? whatsapp.phoneNumber : null,
      phone: general.storePhone ?? null,
    };
  }
  return { tenantId: tenant.id, theme, general, suspended: false, headerMenu, footerMenu, hiddenNavHrefs, storeMode };
}

export const viewport: Viewport = {
  themeColor: "#4f46e5",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export async function generateMetadata(): Promise<Metadata> {
  // Store Admin: metadata is resolved on EVERY navigation and link prefetch, and only needs the
  // store name + favicon for the browser tab - keep those for a minute per admin host instead of
  // re-reading tenant/theme/settings from Firestore each time. Admin pages are never indexed.
  const hdrs = headers();
  if (hdrs.get(IS_ADMIN_HOST_HEADER) === "1") {
    const host = hdrs.get("x-forwarded-host") || hdrs.get("host") || "";
    const meta = await processCache(`admin-meta:${host}`, 60_000, async () => {
      const r = await resolveThemeAndSettings();
      return { name: r.general.storeName || "Store", favicon: r.theme.logos.favicon || "", apple: r.theme.logos.appleTouchIcon || "" };
    }).catch(() => ({ name: "Store", favicon: "", apple: "" }));
    return {
      title: { default: `${meta.name} - Store Admin`, template: `%s | ${meta.name} Admin` },
      robots: { index: false, follow: false },
      icons: meta.favicon ? { icon: meta.favicon, apple: meta.apple || meta.favicon } : undefined,
    };
  }
  const { tenantId, theme, general, suspended } = await resolveThemeAndSettings();
  if (!tenantId) {
    return {
      metadataBase: new URL(PLATFORM_SITE_URL),
      title: {
        default: "Webriiz Platform - Online Store Builder for Pakistan & Global Brands",
        template: "%s | Webriiz Platform",
      },
      description: "Launch your online store with local payments (Cash on Delivery, bank transfer, JazzCash / EasyPaisa), 6+ Pakistani courier tracking (TCS, PostEx, Trax, Leopards, CallCourier, Couriers Next), WhatsApp order updates and your own domain - no setup or monthly fee.",
      keywords: ["e-commerce SaaS", "Pakistan e-commerce", "online store builder Pakistan", "JazzCash payments", "EasyPaisa payments", "cash on delivery store", "PostEx tracking", "CallCourier tracking", "Trax tracking", "TCS tracking", "Leopards tracking", "Couriers Next tracking", "WhatsApp order updates", "Webriiz"],
      alternates: {
        canonical: PLATFORM_SITE_URL,
      },
      openGraph: {
        type: "website",
        locale: "en_US",
        url: PLATFORM_SITE_URL,
        title: "Webriiz - Online Store Builder for Pakistan & Global Brands",
        description: "Launch your online store with local payments, 6+ Pakistani courier tracking, WhatsApp order updates and your own domain - no setup or monthly fee.",
        siteName: "Webriiz Platform",
      },
      twitter: {
        card: "summary_large_image",
        title: "Webriiz - Online Store Builder for Pakistan",
        description: "Launch your online store with local payments, 6+ courier tracking and WhatsApp order updates - no setup or monthly fee.",
      },
      robots: {
        index: true,
        follow: true,
      },
    };
  }
  if (suspended) return { title: "Store unavailable" };

  const storeName = general.storeName || "Online Store";
  const storeTitle = general.seoTitle || storeName;
  // Settings → SEO description; otherwise a neutral line (no invented shipping/returns claims).
  const storeDesc = general.seoDescription || `Shop online at ${storeName}.`;
  const storeLogo = theme.logos.logoLight || theme.logos.logoDark || theme.logos.favicon;

  return {
    title: {
      default: storeTitle,
      template: `%s | ${general.storeName}`,
    },
    description: storeDesc,
    keywords: [general.storeName, "online store", "e-commerce", "buy online"],
    openGraph: {
      type: "website",
      locale: "en_US",
      title: storeTitle,
      description: storeDesc,
      siteName: general.storeName,
      images: storeLogo ? [{ url: storeLogo }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: storeTitle,
      description: storeDesc,
      images: storeLogo ? [storeLogo] : undefined,
    },
    robots: {
      index: true,
      follow: true,
    },
    icons: theme.logos.favicon
      ? {
          icon: theme.logos.favicon,
          apple: theme.logos.appleTouchIcon || theme.logos.favicon,
        }
      : undefined,
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
  params: any;
}) {
  const { tenantId, theme, general, suspended, headerMenu, footerMenu, hiddenNavHrefs, storeMode } = await resolveThemeAndSettings();
  // A store with a live custom domain: visitors on its default {slug}.ROOT_DOMAIN /
  // admin-{slug}.ROOT_DOMAIN address go to the same page on the custom domain.
  // getCurrentTenant() is request-memoized - no extra read.
  if (tenantId && !suspended) {
    const customDomainRedirect = getCustomDomainRedirect(await getCurrentTenant());
    if (customDomainRedirect) redirect(customDomainRedirect);
  }
  const cssText = themeToCssText(theme);
  const bodyFontKey = (theme.typography?.bodyFont as FontKey) ?? "poppins";
  const headingFontKey = (theme.typography?.headingFont as FontKey) ?? "poppins";

  let bodyFont = { className: poppins.className, variable: poppins.variable, cssVar: "--font-poppins" };
  let headingFont = { className: poppins.className, variable: poppins.variable, cssVar: "--font-poppins" };

  if (bodyFontKey !== "poppins" || headingFontKey !== "poppins") {
    const { FONT_PRESETS } = await import("@/lib/theme/fonts");
    bodyFont = FONT_PRESETS[bodyFontKey] ?? bodyFont;
    headingFont = FONT_PRESETS[headingFontKey] ?? headingFont;
  }

  const activeFontVariables = Array.from(new Set([bodyFont.variable, headingFont.variable])).join(" ");

  const reqHeaders = headers();
  const isAdminHost = reqHeaders.get(IS_ADMIN_HOST_HEADER) === "1" || reqHeaders.get(IS_SUPER_ADMIN_HOST_HEADER) === "1";
  // Website color mode is the admin's choice (Customizer -> Colors), rendered here on the server
  // so the page never flashes light first. Never on the admin / super-admin panels.
  // (Local dev serves /admin on the store host - the original path keeps it light there too.)
  const originalPath = reqHeaders.get(ORIGINAL_PATH_HEADER) ?? "";
  const storeDark = !isAdminHost && !/^\/(admin|superadmin)(\/|$|\?)/.test(originalPath) && isStoreDark(theme);

  return (
    <html
      lang="en"
      dir=""
      className={`${bodyFont.className} ${activeFontVariables}${storeDark ? " dark" : ""}`}
      data-card-style={(theme as { cards?: { applyToProductCards?: boolean } }).cards?.applyToProductCards ? "theme" : "design"}
    >
      <head>
        <style
          id="theme-vars"
          dangerouslySetInnerHTML={{
            // var() must reference the font's CSS custom property NAME (cssVar, e.g.
            // --font-inter); `variable` is next/font's class name and is only used on <html>.
            __html: `${cssText}\n:root { --font-body: var(${bodyFont.cssVar}); --font-heading: var(${headingFont.cssVar}); }`,
          }}
        />
      </head>
      {/* Font size / line height come from the theme (globals.css body rule) - no text-base here,
          it used to override them. Dark colours come from the theme's .dark block (admin-chosen
          dark mode; see src/lib/theme/dark-mode.ts). */}
      <body className="bg-[var(--background,white)] dark:bg-[var(--background,#121212)] text-[var(--text,#111827)] dark:text-[var(--text,#e5e5e5)]">
        <CurrencyProvider currency={general.currency} currencySymbol={general.currencySymbol}>
          <StoreModeProvider value={storeMode}>
          <ClientProviders
            isAdminHost={isAdminHost}
            headerSettings={theme.header}
            footerSettings={theme.footer}
            storeName={general.storeName}
            tenantId={tenantId ?? ""}
            popupConfig={(theme as any).popup}
            themePresetId={(theme as any).presetId}
            cartSettings={(theme as any).cart}
            announcementBarSettings={(theme as any).announcementBar}
            headerMenu={headerMenu as any}
            footerMenu={footerMenu as any}
            hiddenNavHrefs={hiddenNavHrefs}
            logos={theme.logos}
            socialLinks={general.socialLinks}
            storeContact={{ storeAddress: general.storeAddress, storeEmail: general.storeEmail, storePhone: general.storePhone }}
          >
            {suspended ? (
              <div className="flex min-h-[60vh] flex-col items-center justify-center gap-2 px-6 text-center">
                <h1 className="text-2xl font-semibold">This store is currently unavailable</h1>
                <p className="text-neutral-500">Please check back later.</p>
              </div>
            ) : (
              children
            )}
          </ClientProviders>
          </StoreModeProvider>
        </CurrencyProvider>
      </body>
    </html>
  );
}
