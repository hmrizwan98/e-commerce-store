"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BuildingStorefrontIcon,
  ChartBarIcon,
  BanknotesIcon,
  PlusCircleIcon,
  ArrowTopRightOnSquareIcon,
  Bars3Icon,
  XMarkIcon,
  ArrowRightOnRectangleIcon,
  ShieldCheckIcon,
  Cog6ToothIcon,
  BellIcon,
} from "@heroicons/react/24/outline";
import NotificationBell from "./NotificationBell";
import { useSuperAdminUnread } from "./useSuperAdminUnread";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  exact?: boolean;
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "PLATFORM OVERVIEW",
    items: [
      { href: "/", label: "Dashboard", icon: ChartBarIcon, exact: true },
      { href: "/stores", label: "Store Management", icon: BuildingStorefrontIcon },
      { href: "/new", label: "Create New Store", icon: PlusCircleIcon },
    ],
  },
  {
    title: "FINANCIALS",
    items: [{ href: "/finance", label: "Finance & Payouts", icon: BanknotesIcon }],
  },
  {
    title: "PLATFORM",
    items: [
      { href: "/notifications", label: "Notifications", icon: BellIcon },
      { href: "/settings", label: "Platform Settings", icon: Cog6ToothIcon },
    ],
  },
  {
    title: "PUBLIC PLATFORM",
    items: [{ href: "https://webriiz.com", label: "Platform Marketing", icon: ArrowTopRightOnSquareIcon }],
  },
];

export default function SuperAdminShell({
  email,
  children,
}: {
  email?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const unread = useSuperAdminUnread();

  const handleLogout = async () => {
    await fetch("/api/admin/session", { method: "DELETE" });
    router.push("/login" as any);
    router.refresh();
  };

  const isActive = (href: string, exact?: boolean) => {
    const cleanPath = pathname.startsWith("/superadmin") ? (pathname.slice(11) || "/") : pathname;
    if (exact) return cleanPath === href;
    return cleanPath.startsWith(href);
  };

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-neutral-900 text-neutral-900 dark:text-neutral-100 font-sans antialiased">
      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 bg-neutral-950/80 backdrop-blur-sm z-40 lg:hidden"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-72 bg-neutral-950 border-r border-neutral-800 flex flex-col justify-between transition-transform duration-300 ease-in-out shrink-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="p-6 space-y-8 overflow-y-auto flex-1">
          {/* Logo Brand Header */}
          <div className="flex items-center justify-between">
            <Link prefetch={false} href={"/superadmin" as any} className="flex items-center gap-3 group">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-primary-6000 via-indigo-600 to-cyan-500 flex items-center justify-center text-white shadow-lg shadow-primary-6000/20 group-hover:scale-105 transition-transform">
                <ShieldCheckIcon className="w-6 h-6" />
              </div>
              <div>
                <span className="font-extrabold text-base tracking-tight text-white block leading-tight">
                  Super Admin
                </span>
                <span className="text-[11px] font-mono text-neutral-400 block">SaaS Control Center</span>
              </div>
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="lg:hidden p-1.5 rounded-lg text-neutral-400 hover:text-white"
            >
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Groups */}
          <nav className="space-y-6">
            {NAV_GROUPS.map((group) => (
              <div key={group.title} className="space-y-2">
                <h3 className="px-3 text-[10px] font-bold uppercase tracking-wider font-mono text-neutral-300">
                  {group.title}
                </h3>
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const active = isActive(item.href, item.exact);
                    const Icon = item.icon;
                    return (
                      <Link
                        prefetch={false}
                        key={item.href}
                        href={item.href as any}
                        onClick={() => setMobileOpen(false)}
                        className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                          active
                            ? "bg-gradient-to-r from-primary-6000/20 to-indigo-600/20 text-white border border-primary-500/30 font-semibold"
                            : "text-neutral-300 hover:text-white hover:bg-neutral-900"
                        }`}
                      >
                        <Icon className={`w-5 h-5 ${active ? "text-primary-400" : "text-neutral-400"}`} />
                        <span>{item.label}</span>
                        {item.href === "/notifications" && unread > 0 && (
                          <span className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center" aria-label={`${unread} unread`}>
                            {unread > 99 ? "99+" : unread}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* Sidebar Footer User Info */}
        <div className="p-4 border-t border-neutral-900 bg-neutral-950/50 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-white truncate">{email || "Super Admin"}</span>
            <span className="block text-[10px] font-mono text-emerald-400 flex items-center gap-1.5 mt-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Authenticated
            </span>
          </div>
          <button
            onClick={handleLogout}
            title="Log out"
            className="p-2 rounded-xl text-neutral-400 hover:text-red-400 hover:bg-neutral-900 transition-colors"
          >
            <ArrowRightOnRectangleIcon className="w-5 h-5" />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-screen min-w-0 overflow-hidden bg-[#f0f4fa] dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100">
        {/* Top Header Bar matching input_file_1.png */}
        <header className="sticky top-0 z-30 h-16 shrink-0 bg-gradient-to-r from-indigo-500 via-sky-400 to-cyan-400 text-white shadow-md px-4 sm:px-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl text-white hover:bg-white/10"
            >
              <Bars3Icon className="w-6 h-6" />
            </button>
            <div className="flex items-center gap-2 text-xs font-semibold text-white/90">
              <span className="bg-white/[0.15] px-2.5 py-1 rounded-md">Super Admin</span>
              <span>/</span>
              <span className="capitalize font-bold text-white">
                {pathname.split("/").pop() || "Dashboard"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <NotificationBell count={unread} />
            {email && <span className="text-xs font-semibold text-white/90 bg-white/[0.15] px-3 py-1.5 rounded-lg">{email}</span>}
          </div>
        </header>

        {/* Canvas Body */}
        <main className="flex-1 p-4 sm:p-5 lg:p-6 max-w-7xl w-full mx-auto relative overflow-y-auto flex flex-col min-h-0">{children}</main>
      </div>
    </div>
  );
}
