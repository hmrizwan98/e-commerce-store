"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { skeletonForHref } from "./RouteSkeleton";
import { motion } from "framer-motion";
import {
  HomeIcon,
  ShoppingBagIcon,
  TagIcon,
  BuildingStorefrontIcon,
  ArrowLeftIcon,
  ArrowTopRightOnSquareIcon,
  ArrowPathIcon,
  ArchiveBoxIcon,
  TruckIcon,
  RectangleStackIcon,
  Bars3BottomLeftIcon,
  RectangleGroupIcon,
  PhotoIcon,
  GiftIcon,
  MegaphoneIcon,
  StarIcon,
  DocumentTextIcon,
  QuestionMarkCircleIcon,
  ChatBubbleLeftRightIcon,
  NewspaperIcon,
  ShoppingCartIcon,
  UsersIcon,
  BanknotesIcon,
  ChartBarIcon,
  Cog6ToothIcon,
  PaintBrushIcon,
  Bars3Icon,
  XMarkIcon,
  ChevronDoubleLeftIcon,
  ChevronDoubleRightIcon,
  SparklesIcon,
  BellIcon,
  EnvelopeIcon,
} from "@heroicons/react/24/outline";
import dynamic from "next/dynamic";
import { installChimeUnlock, playChime } from "@/lib/notifications/chime";
import { newlyArrived, startPoller, type Poller } from "@/lib/notifications/poller";

// Code-split the assistant (its growing knowledge/troubleshooting registries + framer-motion
// drawer) out of the main AdminShell bundle - only fetched once an admin actually opens it,
// so it doesn't add to the initial admin page-load weight.
const StoreAssistantDrawer = dynamic(() => import("./assistant/StoreAssistantDrawer"), {
  ssr: false,
});

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  title?: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    items: [{ label: "Dashboard", href: "/admin", icon: HomeIcon }],
  },
  {
    title: "Catalog",
    items: [
      { label: "Products", href: "/admin/products", icon: ShoppingBagIcon },
      { label: "Categories", href: "/admin/categories", icon: TagIcon },
      { label: "Brands", href: "/admin/brands", icon: BuildingStorefrontIcon },
      { label: "Inventory", href: "/admin/inventory", icon: ArchiveBoxIcon },
      { label: "HHC Dropshipping", href: "/admin/dropshipping", icon: TruckIcon },
    ],
  },
  {
    title: "Content",
    items: [
      { label: "Menus", href: "/admin/menus", icon: Bars3BottomLeftIcon },
      { label: "Pages", href: "/admin/pages", icon: DocumentTextIcon },
      { label: "FAQs", href: "/admin/faqs", icon: QuestionMarkCircleIcon },
      { label: "Reviews", href: "/admin/reviews", icon: StarIcon },
      { label: "Blog Posts", href: "/admin/blog-posts", icon: NewspaperIcon },
    ],
  },
  {
    title: "Sales",
    items: [
      { label: "Orders", href: "/admin/orders", icon: ShoppingCartIcon },
      { label: "Customers", href: "/admin/customers", icon: UsersIcon },
      { label: "Messages", href: "/admin/messages", icon: EnvelopeIcon },
      { label: "Finance", href: "/admin/finance", icon: BanknotesIcon },
    ],
  },
  {
    title: "",
    items: [{ label: "Analytics", href: "/admin/analytics", icon: ChartBarIcon }],
  },
  {
    title: "Appearance",
    items: [
      { label: "Theme Catalog", href: "/admin/appearance/themes", icon: BuildingStorefrontIcon },
      { label: "Customize Storefront", href: "/admin/appearance/customize", icon: PaintBrushIcon },
      { label: "Popups & Modals", href: "/admin/appearance/popups", icon: MegaphoneIcon },
    ],
  },
  {
    title: "",
    items: [
      { label: "Notifications", href: "/admin/notifications", icon: BellIcon },
      { label: "Settings", href: "/admin/settings", icon: Cog6ToothIcon },
    ],
  },
];

import { getAdminThemePreset } from "@/lib/theme/admin-theme-presets";
import { generateColorScale } from "@/lib/theme/color-scale";
import { ECOMMERCE_ONLY_ADMIN_PATHS, pathIsUnder } from "@/lib/store-mode/store-mode";

const COLLAPSE_STORAGE_KEY = "admin_sidebar_collapsed";

export default function AdminShell({
  email,
  adminTheme = "indigo",
  storefrontUrl,
  isCatalogue = false,
  children,
}: {
  email?: string;
  adminTheme?: string;
  storefrontUrl?: string;
  /** Catalogue website: hide the selling sections (orders, customers, finance, stock, dropshipping). */
  isCatalogue?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const navGroups = useMemo(
    () =>
      isCatalogue
        ? NAV_GROUPS.map((g) => ({ ...g, title: g.title === "Sales" ? "Enquiries" : g.title, items: g.items.filter((it) => !pathIsUnder(it.href, ECOMMERCE_ONLY_ADMIN_PATHS)) })).filter((g) => g.items.length > 0)
        : NAV_GROUPS,
    [isCatalogue]
  );
  const searchParams = useSearchParams();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [floatingAssistantVisible, setFloatingAssistantVisible] = useState(true);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  // The page a clicked admin link is going to. Admin links don't prefetch (Firestore quota), so
  // without this the old page just sat there until the server answered. Now the target page's
  // skeleton shows at once and the real page replaces it when it arrives.
  const searchKey = searchParams?.toString() ?? "";
  useEffect(() => {
    setPendingHref(null);
  }, [pathname, searchKey]);
  useEffect(() => {
    if (!pendingHref) return;
    // Safety net: a navigation that never completes must not hide the page forever.
    const t = window.setTimeout(() => setPendingHref(null), 20000);
    return () => window.clearTimeout(t);
  }, [pendingHref]);

  const onShellClickCapture = (e: React.MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
    let url: URL;
    try {
      url = new URL(a.href, window.location.href);
    } catch {
      return;
    }
    if (url.origin !== window.location.origin || !url.pathname.startsWith("/admin")) return;
    const next = url.pathname + url.search;
    if (next === window.location.pathname + window.location.search) return; // same page / hash link
    setPendingHref(next);
  };

  const preset = getAdminThemePreset(adminTheme);
  const colorScale = generateColorScale(preset.accentColor);

  const styleVars: Record<string, string> = {
    "--c-primary-50": colorScale["50"],
    "--c-primary-100": colorScale["100"],
    "--c-primary-200": colorScale["200"],
    "--c-primary-300": colorScale["300"],
    "--c-primary-400": colorScale["400"],
    "--c-primary-500": colorScale["500"],
    "--c-primary-600": colorScale["600"],
    "--c-primary-700": colorScale["700"],
    "--c-primary-800": colorScale["800"],
    "--c-primary-900": colorScale["900"],
    "--btn-bg": `rgb(${colorScale["600"]})`,
    "--btn-hover-bg": `rgb(${colorScale["700"]})`,
    "--btn-text": "#ffffff",
  };

  useEffect(() => {
    try {
      window.localStorage.removeItem("admin_sidebar_collapsed");
      window.localStorage.removeItem("admin:sidebarCollapsed");
    } catch { }
    setCollapsed(false);
  }, []);

  // Shared Web Audio chime (src/lib/notifications/chime.ts): unlocked on the admin's first
  // click/keypress, since browsers keep audio suspended until a user gesture.
  useEffect(() => installChimeUnlock(), []);

  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);

  const markOrderAsViewed = (orderId: string) => {
    try {
      const raw = localStorage.getItem("admin_viewed_order_ids");
      const list: string[] = raw ? JSON.parse(raw) : [];
      if (!list.includes(orderId)) {
        list.push(orderId);
        localStorage.setItem("admin_viewed_order_ids", JSON.stringify(list));
      }
    } catch {}
  };

  const getViewedOrderIds = (): string[] => {
    try {
      const raw = localStorage.getItem("admin_viewed_order_ids");
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  };

  useEffect(() => {
    const match = pathname?.match(/\/orders\/([^\/]+)/);
    if (match && match[1]) {
      markOrderAsViewed(match[1]);
    }
  }, [pathname]);

  // Kept across client-side navigations (refs, not per-effect locals) so moving between
  // admin pages doesn't reset the baseline and miss an order/notification that arrived in between.
  const knownPendingIdsRef = useRef<string[] | null>(null);
  const knownNotificationIdsRef = useRef<string[] | null>(null);
  // Unread contact-message count from the previous poll (null = first poll: never toast on load).
  const knownMessageCountRef = useRef<number | null>(null);
  const pollerRef = useRef<Poller | null>(null);
  // Last answers of the poll - the server omits lists that haven't changed (see the API route).
  const pendingSigRef = useRef("");
  const knownPendingListRef = useRef<string[]>([]);
  const knownNotesRef = useRef<{ count: number; items: { id: string; title: string }[] } | null>(null);

  // One poll (/api/admin/pending-orders also returns unread store notifications) every 30 s,
  // only while this admin tab is on screen - paused when hidden (another tab / minimised),
  // checked once on return, never two requests at once (poller.ts). Idle tabs slow down to
  // every 2 min instead of stopping: an admin waiting for orders still hears the chime.
  useEffect(() => {
    // Remember the last pending-orders answer across reloads / new tabs (localStorage is per
    // admin host = per store), so a fresh page load doesn't re-read every pending order.
    const POLL_STORE_KEY = "webriiz:admin-pending-orders";
    try {
      const saved = JSON.parse(window.localStorage.getItem(POLL_STORE_KEY) || "null");
      if (saved && typeof saved.sig === "string" && Array.isArray(saved.ids)) {
        pendingSigRef.current = saved.sig;
        knownPendingListRef.current = saved.ids.filter((x: unknown) => typeof x === "string");
      }
    } catch {
      // ignore unreadable storage
    }
    const fetchPending = async () => {
      // Send back what we already know, so the server can skip re-reading unchanged lists
      // (each Firestore document read counts against the free daily quota).
      const qs = new URLSearchParams();
      if (pendingSigRef.current) qs.set("os", pendingSigRef.current);
      if (knownNotesRef.current) qs.set("nc", String(knownNotesRef.current.count));
      const query = qs.toString();
      const res = await fetch(`/api/admin/pending-orders${query ? `?${query}` : ""}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.notifications?.items)) {
        knownNotesRef.current = { count: data.notifications.count || 0, items: data.notifications.items };
      } else if (knownNotesRef.current) {
        knownNotesRef.current = { ...knownNotesRef.current, count: data.notifications?.count || 0 };
      }
      if (Array.isArray(data.pendingIds)) knownPendingListRef.current = data.pendingIds;
      pendingSigRef.current = data.pendingSig || "";
      try {
        window.localStorage.setItem(
          POLL_STORE_KEY,
          JSON.stringify({ sig: pendingSigRef.current, ids: knownPendingListRef.current })
        );
      } catch {
        // storage full / disabled - just re-read next time
      }
      const pendingIds: string[] = knownPendingListRef.current;
      const viewedIds = getViewedOrderIds();
      setUnreadCount(pendingIds.filter((id) => !viewedIds.includes(id)).length);

      // null = first poll of this session: just record the baseline (a page load never chimes).
      const newOrders = newlyArrived(knownPendingIdsRef.current, pendingIds);
      knownPendingIdsRef.current = pendingIds;

      const notes: { id: string; title: string }[] = knownNotesRef.current?.items || [];
      setUnreadNotifications(data.notifications?.count || 0);
      const newNotes = newlyArrived(
        knownNotificationIdsRef.current,
        notes.map((n) => n.id)
      );
      knownNotificationIdsRef.current = notes.map((n) => n.id);

      const messageCount: number = data.messages?.count || 0;
      setUnreadMessages(messageCount);
      const newMessages =
        knownMessageCountRef.current !== null && messageCount > knownMessageCountRef.current
          ? messageCount - knownMessageCountRef.current
          : 0;
      knownMessageCountRef.current = messageCount;

      if (newOrders.length > 0) {
        toast.success(`🔔 ${newOrders.length} new order(s) received!`, { duration: 6000 });
        void playChime("order");
      } else if (newNotes.length > 0) {
        const first = notes.find((n) => n.id === newNotes[0]);
        toast(first?.title || "You have a new notification", { icon: "🔔", duration: 6000 });
        void playChime("notice");
      } else if (newMessages > 0) {
        toast(
          (t) => (
            <span>
              {newMessages === 1 ? "New customer message" : `${newMessages} new customer messages`} -{" "}
              <a
                href="/admin/messages?filter=unread"
                className="font-bold underline"
                onClick={() => toast.dismiss(t.id)}
              >
                Open inbox
              </a>
            </span>
          ),
          { icon: "✉️", duration: 8000 }
        );
        void playChime("notice");
      }
    };

    // Every 30 s while someone is using the admin; after 10 min without mouse/keyboard/touch,
    // every 2 min (a tab left open all day used ~600 Firestore reads an hour). Coming back to
    // the page or any activity polls immediately.
    pollerRef.current = startPoller(fetchPending, 30000, undefined, {
      idleMs: 10 * 60 * 1000,
      idleIntervalMs: 2 * 60 * 1000,
    });
    return () => {
      pollerRef.current?.stop();
      pollerRef.current = null;
    };
  }, []);

  // Re-poll on navigation so the badges update right after viewing an order / notification
  // (coalesced with any poll already in flight).
  useEffect(() => {
    pollerRef.current?.trigger();
  }, [pathname]);

  // The notifications page tells the shell when it marks items read, so the badge updates now.
  useEffect(() => {
    const onChange = () => pollerRef.current?.trigger();
    window.addEventListener("webriiz:notifications-changed", onChange);
    window.addEventListener("webriiz:messages-changed", onChange);
    return () => {
      window.removeEventListener("webriiz:notifications-changed", onChange);
      window.removeEventListener("webriiz:messages-changed", onChange);
    };
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? "1" : "0");
      return next;
    });
  };

  const normalizedPathname = (pathname || "").replace(/^\/store\/[^\/]+/, "") || "/admin";

  // "Back" is only for pages INSIDE a section (product edit, new order, bulk import...),
  // and it goes to that section's list - not browser history. History-back used to step
  // through list pages (?page=3 -> ?page=2) instead of leaving the page; the list's own
  // pagination handles paging. Top-level sections are /admin/<x>, plus /admin/appearance/<x>
  // (appearance has no index page of its own - Customize, Themes, Popups are sidebar items).
  const pathSegments = normalizedPathname.split("/").filter(Boolean);
  const sectionDepth = pathSegments[1] === "appearance" ? 3 : 2;
  const parentPath =
    pathSegments[0] === "admin" && pathSegments.length > sectionDepth
      ? `/${pathSegments.slice(0, sectionDepth).join("/")}`
      : null;
  const isSubPage = parentPath !== null;

  // Remember the exact list URL (page, filters, search) so Back returns to the same page of the list.
  useEffect(() => {
    if (pathSegments[0] !== "admin" || pathSegments.length !== sectionDepth) return;
    try {
      const qs = searchParams?.toString();
      sessionStorage.setItem(`admin:list:${normalizedPathname}`, window.location.pathname + (qs ? `?${qs}` : ""));
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchParams]);

  const handleBack = () => {
    if (!parentPath) return;
    let target: string = parentPath;
    try {
      target = sessionStorage.getItem(`admin:list:${parentPath}`) || parentPath;
    } catch {}
    router.push(target as any);
  };

  const isActive = (href: string) => {
    if (href === "/admin") {
      return normalizedPathname === "/admin";
    }
    return normalizedPathname.startsWith(href);
  };

  const handleLogout = async () => {
    await fetch("/api/admin/session", { method: "DELETE" });
    router.push("/admin/login");
    router.refresh();
  };

  const badgeFor = (href: string) =>
    href === "/admin/orders"
      ? unreadCount
      : href === "/admin/notifications"
      ? unreadNotifications
      : href === "/admin/messages"
      ? unreadMessages
      : 0;
  // The notification summary is capped at 20 ids per poll.
  const badgeLabel = (n: number) => (n >= 20 ? "20+" : String(n));
  // Messages come from an exact count(), not a capped id list.
  const badgeLabelFor = (href: string) => {
    const n = badgeFor(href);
    return href === "/admin/messages" ? (n > 99 ? "99+" : String(n)) : badgeLabel(n);
  };

  const sidebarContent = (
    <>
      {/* Sidebar Top Brand Box - h-16 aligned with Header Bar */}
      <div className={`h-16 flex items-center border-b border-white/10 ${preset.sidebarBg} shrink-0 ${collapsed ? "px-2 justify-center" : "px-5 justify-between"}`}>
        {!collapsed ? (
          <div className="flex items-center">
            <span className="font-extrabold text-sm tracking-tight text-white block leading-none truncate">Store Admin</span>
          </div>
        ) : (
          <div className="flex items-center justify-center">
            <span className="font-extrabold text-xs text-white">SA</span>
          </div>
        )}

        <button
          onClick={toggleCollapsed}
          className="hidden md:flex p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronDoubleRightIcon className="w-4 h-4" /> : <ChevronDoubleLeftIcon className="w-4 h-4" />}
        </button>
        <button onClick={() => setMobileOpen(false)} className="md:hidden p-1.5 text-white/70 hover:text-white shrink-0">
          <XMarkIcon className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Group Items with Curved Notch Cutout */}
      <nav className={`flex-1 overflow-y-auto py-4 pl-3 pr-0 space-y-4 ${preset.sidebarBg}`}>
        {/* Store Assistant Button */}
        <div className="pr-3">
          <button
            type="button"
            onClick={() => setAssistantOpen(true)}
            className={`w-full relative flex items-center justify-between h-10 px-3.5 rounded-xl transition-all group cursor-pointer bg-gradient-to-r from-primary-6000/25 via-indigo-600/25 to-cyan-500/20 hover:from-primary-6000/40 hover:to-indigo-600/40 border border-primary-400/30 text-white shadow-xs ${
              collapsed ? "justify-center px-0" : ""
            }`}
            title="Open Webriz Store Assistant"
          >
            <div className="flex items-center gap-2.5">
              <SparklesIcon className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
              {!collapsed && (
                <span className="text-xs font-extrabold tracking-tight text-white">Store Assistant</span>
              )}
            </div>
          </button>
        </div>

        {navGroups.map((group, i) => (
          <div key={i}>
            {group.title && !collapsed && (
              <div className="px-3 mb-2 text-[10px] font-extrabold uppercase tracking-widest font-mono text-slate-400 opacity-80">
                {group.title}
              </div>
            )}
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                const isPending = pendingHref === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href as any}
                    // NEVER prefetch={true} here: it server-renders ~25 whole admin pages (with all
                    // their Firestore queries) on every admin page load - measured ~700 document
                    // reads per page view, which emptied the free 50k/day Firestore quota
                    // (RESOURCE_EXHAUSTED -> "Something went wrong" / 504 timeouts everywhere).
                    // The page is fetched on click instead; its loading.tsx skeleton shows meanwhile.
                    prefetch={false}
                    onClick={() => {
                      if (item.href !== pathname) {
                        setPendingHref(item.href);
                      }
                    }}
                    title={collapsed ? item.label : undefined}
                    className={`relative flex items-center h-11 transition-colors group cursor-pointer ${collapsed ? "justify-center px-0" : "justify-between pl-4 pr-3"
                      }`}
                  >
                    {active && (
                      <motion.div
                        layoutId="curvedActiveTab"
                        className="absolute inset-0 bg-[#f0f4fa] dark:bg-slate-950 rounded-l-2xl shadow-xs z-0 pointer-events-none"
                        transition={{ type: "spring", stiffness: 450, damping: 35 }}
                      >
                        {/* Top Concave Curve Notch - Inward Curve */}
                        <div className="absolute -top-4 right-0 w-4 h-4 overflow-hidden pointer-events-none">
                          <svg viewBox="0 0 16 16" className="w-4 h-4 fill-[#f0f4fa] dark:fill-slate-950">
                            <path d="M 16 16 L 16 0 A 16 16 0 0 1 0 16 Z" />
                          </svg>
                        </div>

                        {/* Bottom Concave Curve Notch - Inward Curve */}
                        <div className="absolute -bottom-4 right-0 w-4 h-4 overflow-hidden pointer-events-none">
                          <svg viewBox="0 0 16 16" className="w-4 h-4 fill-[#f0f4fa] dark:fill-slate-950">
                            <path d="M 16 0 L 16 16 A 16 16 0 0 0 0 0 Z" />
                          </svg>
                        </div>
                      </motion.div>
                    )}

                    <div className={`relative z-10 flex items-center gap-3 min-w-0 ${collapsed ? "justify-center w-full" : ""
                      } ${active ? preset.activeTextColor : "text-slate-400 group-hover:text-white"
                      }`}>
                      <Icon className={`w-5 h-5 flex-shrink-0 transition-transform group-hover:scale-110 ${active ? "stroke-[2.5]" : "opacity-80"}`} />
                      {!collapsed && (
                        <div className="flex items-center gap-2 truncate">
                          <span className="truncate text-xs font-extrabold tracking-tight">{item.label}</span>
                          {isPending && (
                            <ArrowPathIcon className="w-3.5 h-3.5 animate-spin text-primary-400 shrink-0" />
                          )}
                          {badgeFor(item.href) > 0 && !isPending && (
                            <span className="px-1.5 py-0.5 text-[9px] font-black rounded-full bg-rose-500 text-white shadow-2xs leading-none shrink-0">
                              {badgeLabelFor(item.href)}
                            </span>
                          )}
                        </div>
                      )}
                      {collapsed && badgeFor(item.href) > 0 && !isPending && (
                        <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-slate-900" />
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </>
  );

  return (
    <div onClickCapture={onShellClickCapture} className="h-screen w-screen flex overflow-hidden print:block print:h-auto print:w-auto print:overflow-visible print:bg-white bg-[#f0f4fa] dark:bg-slate-950 font-sans antialiased tracking-normal text-slate-900 dark:text-slate-100" style={styleVars as any}>
      {/* Desktop sidebar - Collapsible w-16 (Closed/Patla) vs w-60 (Open) - Border removed for seamless cutout */}
      <aside
        className={`h-screen flex-shrink-0 hidden md:flex print:!hidden flex-col ${preset.sidebarBg} transition-all duration-200 ${collapsed ? "w-16" : "w-60"
          }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden print:hidden">
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside className={`absolute inset-y-0 left-0 w-60 flex flex-col ${preset.sidebarBg} shadow-2xl border-r border-slate-800`}>
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col h-screen min-w-0 overflow-hidden print:block print:h-auto print:overflow-visible">
        {/* Dynamic Theme Header Bar */}
        <header className={`print:hidden h-16 flex items-center justify-between px-4 md:px-8 ${preset.headerGradient} text-white shadow-md z-20 shrink-0`}>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-1.5 -ml-1.5 text-white hover:bg-white/10 rounded-lg"
              aria-label="Open menu"
            >
              <Bars3Icon className="w-6 h-6" />
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleCollapsed}
                className="hidden md:flex p-1.5 rounded-lg text-white hover:bg-white/10"
                title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              >
                <Bars3Icon className="w-5 h-5" />
              </button>

              {/* Back button for detail/edit subpages */}
              {isSubPage && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="text-xs font-bold text-white bg-white/20 hover:bg-white/30 px-3 py-1.5 rounded-lg transition-colors backdrop-blur-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                  title="Back to the list"
                >
                  <ArrowLeftIcon className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
              )}

              {/* View Storefront Link */}
              {(() => {
                let resolvedStorefrontUrl = storefrontUrl;
                if (!resolvedStorefrontUrl && typeof window !== "undefined") {
                  const host = window.location.hostname;
                  const proto = window.location.protocol;
                  const port = window.location.port ? `:${window.location.port}` : "";
                  const tenantSlugMatch = window.location.pathname.match(/\/store\/([^\/]+)/);
                  if (tenantSlugMatch) {
                    resolvedStorefrontUrl = `/store/${tenantSlugMatch[1]}`;
                  } else if (host.startsWith("admin-")) {
                    const storefrontHost = host.slice(6);
                    resolvedStorefrontUrl = `${proto}//${storefrontHost}${port}/`;
                  } else if (host.startsWith("admin.")) {
                    const storefrontHost = host.slice(6);
                    resolvedStorefrontUrl = `${proto}//${storefrontHost}${port}/`;
                  } else {
                    resolvedStorefrontUrl = "/";
                  }
                }
                return (
                  <a
                    href={resolvedStorefrontUrl || "/"}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-semibold text-white/90 hover:text-white bg-white/[0.15] hover:bg-white/25 px-2.5 py-1.5 rounded-lg transition-colors backdrop-blur-xs flex items-center gap-1.5 cursor-pointer"
                    title="Open live storefront website in new tab"
                  >
                    <BuildingStorefrontIcon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Storefront</span>
                    <ArrowTopRightOnSquareIcon className="w-3 h-3 text-white/70" />
                  </a>
                );
              })()}
            </div>
          </div>

          {/* User Controls & Notifications in Header */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setAssistantOpen(true)}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 transition-colors text-amber-300 flex items-center justify-center relative"
              title="Store Assistant"
            >
              <SparklesIcon className="w-5 h-5 animate-pulse" />
            </button>

            <Link
              prefetch={false}
              href={"/admin/notifications" as any}
              className="relative p-2 rounded-xl bg-white/10 hover:bg-white/20 transition-colors text-white flex items-center justify-center"
              title={unreadNotifications > 0 ? `${badgeLabel(unreadNotifications)} unread notifications` : "Notifications"}
              aria-label={unreadNotifications > 0 ? `${badgeLabel(unreadNotifications)} unread notifications` : "Notifications"}
            >
              <BellIcon className="w-5 h-5" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center shadow-md">
                  {badgeLabel(unreadNotifications)}
                </span>
              )}
            </Link>

            {!isCatalogue && (
            <Link
              prefetch={false}
              href="/admin/orders"
              className="relative p-2 rounded-xl bg-white/10 hover:bg-white/20 transition-colors text-white flex items-center justify-center"
              title={unreadCount > 0 ? `${unreadCount} Unread Orders` : "Orders"}
            >
              <ShoppingCartIcon className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center shadow-md animate-bounce">
                  {unreadCount}
                </span>
              )}
            </Link>
            )}

            <div className="w-8 h-8 rounded-full bg-white/20 border border-white/30 flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-xs">
              {email ? email[0].toUpperCase() : "A"}
            </div>

            <button
              onClick={handleLogout}
              className="text-xs font-semibold text-white/90 hover:text-white hover:underline ml-1"
            >
              Log out
            </button>
          </div>
        </header>

        {/* Dashboard Main View Area */}
        <main className="flex-1 p-4 md:p-6 pb-6 md:pb-8 overflow-y-auto overflow-x-hidden relative flex flex-col min-h-0 print:block print:p-0 print:overflow-visible">
          {pendingHref && (
            <div aria-busy="true" aria-live="polite">
              <span className="sr-only">Loading…</span>
              {skeletonForHref(pendingHref)}
            </div>
          )}
          {/* Kept mounted (only hidden) so a cancelled navigation doesn't lose form input. */}
          <div className={pendingHref ? "hidden" : "contents"}>{children}</div>
        </main>
      </div>

      {/* Floating Action Button (Fixed Bottom-Right Position across every page) */}
      {!assistantOpen && floatingAssistantVisible && (
        <div className="print:hidden fixed bottom-6 right-6 z-40 flex items-center group">
          <button
            type="button"
            onClick={() => setAssistantOpen(true)}
            aria-label="Open Store Assistant"
            className="flex items-center gap-2.5 pl-4 pr-2.5 py-2.5 rounded-full bg-gradient-to-r from-primary-6000 to-indigo-600 hover:from-primary-700 hover:to-indigo-700 text-white font-extrabold text-xs shadow-xl shadow-primary-6000/30 hover:scale-[1.02] active:scale-95 transition-all border border-white/20 cursor-pointer"
          >
            <SparklesIcon className="w-4 h-4 text-amber-300 animate-pulse group-hover:rotate-12 transition-transform" />
            <span className="tracking-tight font-extrabold">Store Assistant</span>
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                setFloatingAssistantVisible(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.stopPropagation();
                  setFloatingAssistantVisible(false);
                }
              }}
              title="Hide floating button (available anytime in top bar and sidebar)"
              className="ml-1 p-1 rounded-full hover:bg-white/20 text-white/70 hover:text-white transition-colors cursor-pointer"
            >
              <XMarkIcon className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      )}

      {/* Store Assistant Slide-Over Drawer */}
      <div className="print:hidden">
        <StoreAssistantDrawer isOpen={assistantOpen} onClose={() => setAssistantOpen(false)} />
      </div>
    </div>
  );
}

