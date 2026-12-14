import React from "react";
import { requireAdmin } from "@/lib/firebase/require-admin";
import { adminDb } from "@/lib/firebase/admin";
import { listContactSubmissions, INBOX_LIMIT } from "@/lib/firebase/repositories/contact-submissions";
import { getGeneralSettings } from "@/lib/firebase/repositories/site-settings";
import MessagesClient from "./MessagesClient";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

/**
 * Store inbox for the storefront Contact form. One query loads the store's messages
 * (newest first, capped at INBOX_LIMIT); search, the All/Unread tab and paging happen
 * here in memory, so moving between pages costs no extra Firestore reads.
 */
export default async function AdminMessagesPage({
  searchParams,
}: {
  searchParams?: { filter?: string; q?: string; page?: string; open?: string };
}) {
  const { tenantId } = await requireAdmin();
  const [all, general] = await Promise.all([listContactSubmissions(adminDb(), tenantId), getGeneralSettings()]);

  const unreadOnly = searchParams?.filter === "unread";
  const q = (searchParams?.q ?? "").trim().slice(0, 100);
  const term = q.toLowerCase();

  const unreadCount = all.filter((m) => m.read !== true).length;
  const matches = all.filter(
    (m) =>
      (!unreadOnly || m.read !== true) &&
      (!term ||
        m.name?.toLowerCase().includes(term) ||
        m.email?.toLowerCase().includes(term) ||
        m.message?.toLowerCase().includes(term))
  );

  const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, parseInt(searchParams?.page ?? "1", 10) || 1), totalPages);
  const rows = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-6 pb-24">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">Messages</h1>
        <p className="text-xs text-slate-500">
          Messages customers send from your store&apos;s Contact page. Reply goes out from your own email app.
        </p>
      </div>
      <MessagesClient
        messages={JSON.parse(JSON.stringify(rows))}
        totalCount={all.length}
        matchCount={matches.length}
        unreadCount={unreadCount}
        unreadOnly={unreadOnly}
        query={q}
        page={page}
        totalPages={totalPages}
        pageSize={PAGE_SIZE}
        initialOpenId={searchParams?.open && rows.some((m) => m.id === searchParams.open) ? searchParams.open : null}
        storeName={general.storeName || "our store"}
        capped={all.length >= INBOX_LIMIT}
      />
    </div>
  );
}
