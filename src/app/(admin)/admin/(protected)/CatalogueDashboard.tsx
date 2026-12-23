import React from "react";
import Link from "next/link";
import { CubeIcon, TagIcon, EnvelopeIcon, PlusIcon, PaintBrushIcon, DocumentTextIcon, ArrowRightIcon, BuildingStorefrontIcon } from "@heroicons/react/24/outline";

export interface CatalogueDashboardProps {
  storeName: string;
  greeting: string;
  productCount: number;
  categoryCount: number;
  brandCount: number;
  unreadMessages: number;
}

/** Dashboard for catalogue websites: what is on the website and the enquiries waiting - no sales. */
export default function CatalogueDashboard({ storeName, greeting, productCount, categoryCount, brandCount, unreadMessages }: CatalogueDashboardProps) {
  const stats = [
    { label: "Products on the website", value: productCount, href: "/admin/products", icon: CubeIcon },
    { label: "Categories", value: categoryCount, href: "/admin/categories", icon: TagIcon },
    { label: "Brands", value: brandCount, href: "/admin/brands", icon: BuildingStorefrontIcon },
    { label: "Unread enquiries", value: unreadMessages, href: "/admin/messages?filter=unread", icon: EnvelopeIcon, highlight: unreadMessages > 0 },
  ];
  const actions = [
    { label: "Add a product", desc: "Photos, description and specifications", href: "/admin/products/new", icon: PlusIcon },
    { label: "Read enquiries", desc: "Messages from the website's forms", href: "/admin/messages", icon: EnvelopeIcon },
    { label: "Customize the website", desc: "Homepage sections, colours, fonts", href: "/admin/appearance/customize", icon: PaintBrushIcon },
    { label: "Edit pages", desc: "About us, privacy and other pages", href: "/admin/pages", icon: DocumentTextIcon },
  ];

  return (
    <div className="space-y-8">
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 shadow-xs border border-slate-200/80 dark:border-slate-800 border-l-4 border-l-indigo-600 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {greeting}, {storeName}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 font-medium">Your catalogue website at a glance. Visitors see your products and send enquiries - there is no cart.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-800 self-start sm:self-auto">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          Catalogue website live
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {stats.map((s) => (
          <Link
            key={s.label}
            prefetch={false}
            href={s.href as any}
            className={`group bg-white dark:bg-slate-900 rounded-3xl p-6 shadow-xs border flex items-center justify-between transition-colors ${
              s.highlight ? "border-amber-300 dark:border-amber-800" : "border-slate-200/80 dark:border-slate-800 hover:border-indigo-300"
            }`}
          >
            <div className="space-y-1">
              <span className="text-xs font-semibold text-slate-500">{s.label}</span>
              <div className="text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">{s.value}</div>
            </div>
            <span className={`w-12 h-12 rounded-2xl grid place-items-center ${s.highlight ? "bg-amber-50 text-amber-600 dark:bg-amber-950/40" : "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400"}`}>
              <s.icon className="w-6 h-6" />
            </span>
          </Link>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 shadow-xs border border-slate-200/80 dark:border-slate-800">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Quick actions</h2>
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {actions.map((a) => (
            <Link
              key={a.label}
              prefetch={false}
              href={a.href as any}
              className="group flex items-center gap-4 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 transition-colors"
            >
              <span className="w-11 h-11 shrink-0 rounded-xl bg-slate-100 dark:bg-slate-800 grid place-items-center text-slate-700 dark:text-slate-200">
                <a.icon className="w-5 h-5" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold text-slate-900 dark:text-white">{a.label}</span>
                <span className="block text-xs text-slate-500">{a.desc}</span>
              </span>
              <ArrowRightIcon className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
