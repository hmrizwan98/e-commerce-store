"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  ArrowLeftIcon,
  ArrowUturnLeftIcon,
  ClipboardDocumentIcon,
  EnvelopeIcon,
  EnvelopeOpenIcon,
  InboxIcon,
  MagnifyingGlassIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import { deleteMessageAction, markAllMessagesReadAction, setMessageReadAction } from "./actions";
import { contactReplyHref } from "@/lib/contact/contact-message";
import AdminPagination from "@/components/admin/AdminPagination";
import type { ContactSubmission } from "@/types/contact-submission";

/** Tell the admin shell to re-poll so the sidebar "Messages" badge updates right away. */
const pingShell = () => window.dispatchEvent(new Event("webriiz:messages-changed"));

function when(ms?: number, long = false) {
  if (!ms) return "";
  const d = new Date(ms);
  const now = new Date();
  if (long) return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return d.toDateString() === now.toDateString()
    ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

const initial = (name: string) => (name?.trim()?.[0] || "?").toUpperCase();

export default function MessagesClient({
  messages,
  totalCount,
  matchCount,
  unreadCount,
  unreadOnly,
  query,
  page,
  totalPages,
  pageSize,
  initialOpenId,
  storeName,
  capped,
}: {
  messages: ContactSubmission[];
  totalCount: number;
  matchCount: number;
  unreadCount: number;
  unreadOnly: boolean;
  query: string;
  page: number;
  totalPages: number;
  pageSize: number;
  initialOpenId: string | null;
  storeName: string;
  capped: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(initialOpenId);
  // Optimistic read state so the dot disappears the moment a message is opened.
  const [readLocal, setReadLocal] = useState<Record<string, boolean>>({});

  useEffect(() => setReadLocal({}), [messages]);
  // Desktop: show the first message in the reading pane instead of an empty panel.
  useEffect(() => {
    if (openId && messages.some((m) => m.id === openId)) return;
    if (typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches) {
      setOpenId(messages[0]?.id ?? null);
    } else {
      setOpenId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);

  const isRead = (m: ContactSubmission) => readLocal[m.id] ?? m.read === true;
  const selected = messages.find((m) => m.id === openId) ?? null;

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, done?: string) => {
    setBusy(true);
    try {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? "Something went wrong.");
      else {
        if (done) toast.success(done);
        pingShell();
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const open = (m: ContactSubmission) => {
    setOpenId(m.id);
    if (!isRead(m)) {
      setReadLocal((r) => ({ ...r, [m.id]: true }));
      void setMessageReadAction(m.id, true).then((res) => {
        if (res.ok) {
          pingShell();
          router.refresh();
        }
      });
    }
  };

  const remove = (m: ContactSubmission) => {
    if (!window.confirm(`Delete the message from ${m.name}? This cannot be undone.`)) return;
    setOpenId(null);
    void run(() => deleteMessageAction(m.id), "Message deleted");
  };

  const copyEmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      toast.success("Email copied");
    } catch {
      toast.error("Could not copy");
    }
  };

  const href = (patch: { filter?: "unread" | null; q?: string; page?: number }) => {
    const filter = patch.filter === undefined ? (unreadOnly ? "unread" : null) : patch.filter;
    const q = patch.q === undefined ? query : patch.q;
    const sp = new URLSearchParams();
    if (filter) sp.set("filter", filter);
    if (q) sp.set("q", q);
    if (patch.page && patch.page > 1) sp.set("page", String(patch.page));
    const s = sp.toString();
    return `/admin/messages${s ? `?${s}` : ""}`;
  };

  const tabs = [
    { label: "All", count: totalCount, to: href({ filter: null, page: 1 }), active: !unreadOnly },
    { label: "Unread", count: unreadCount, to: href({ filter: "unread", page: 1 }), active: unreadOnly },
  ];

  const reply = selected ? contactReplyHref(selected.email, storeName) : null;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {tabs.map((t) => (
            <Link
              prefetch={false}
              key={t.label}
              href={t.to as any}
              aria-current={t.active ? "page" : undefined}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                t.active
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              {t.label}
              <span className={`tabular-nums ${t.active ? "text-white/80" : "text-slate-400"}`}>{t.count}</span>
            </Link>
          ))}
          <button
            type="button"
            disabled={busy || unreadCount === 0}
            onClick={() => run(() => markAllMessagesReadAction(), "All messages marked as read")}
            className="ml-1 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline disabled:opacity-40 disabled:no-underline"
          >
            Mark all as read
          </button>
        </div>
        <form action="/admin/messages" className="relative w-full md:w-72">
          {unreadOnly && <input type="hidden" name="filter" value="unread" />}
          <MagnifyingGlassIcon className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder="Search name, email or message…"
            className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </form>
      </div>

      {messages.length === 0 ? (
        <div className="p-12 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
          <InboxIcon className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-sm font-bold text-slate-700 dark:text-slate-200">
            {query ? `No messages match "${query}"` : unreadOnly ? "You're all caught up" : "No messages yet"}
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
            {query || unreadOnly
              ? "Try another search or look in All."
              : "When a shopper fills in your store's Contact page, the message lands here and the Messages menu shows a badge."}
          </p>
          {(query || unreadOnly) && (
            <Link prefetch={false} href={"/admin/messages" as any} className="inline-block mt-3 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline">
              Show all messages
            </Link>
          )}
        </div>
      ) : (
        <div className="grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] gap-4 items-start">
          {/* List - hidden on phones while a message is open */}
          <div
            className={`rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden ${
              selected ? "hidden lg:block" : ""
            }`}
          >
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {messages.map((m) => {
                const unread = !isRead(m);
                const active = m.id === openId;
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => open(m)}
                      aria-current={active ? "true" : undefined}
                      className={`w-full text-left px-4 py-3.5 flex gap-3 transition-colors ${
                        active
                          ? "bg-indigo-50/80 dark:bg-indigo-950/40"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      }`}
                    >
                      <span
                        className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-xs font-bold ${
                          unread
                            ? "bg-indigo-600 text-white"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                        }`}
                        aria-hidden
                      >
                        {initial(m.name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span
                            className={`text-sm truncate ${
                              unread ? "font-extrabold text-slate-900 dark:text-white" : "font-semibold text-slate-700 dark:text-slate-200"
                            }`}
                          >
                            {m.name}
                          </span>
                          <span className="shrink-0 text-[11px] text-slate-400 tabular-nums" suppressHydrationWarning>
                            {when(m.createdAt)}
                          </span>
                        </span>
                        <span className="block text-[11px] text-slate-400 truncate">{m.email}</span>
                        <span
                          className={`block text-xs truncate mt-0.5 ${
                            unread ? "text-slate-700 dark:text-slate-200" : "text-slate-500 dark:text-slate-400"
                          }`}
                        >
                          {m.message}
                        </span>
                      </span>
                      {unread && <span className="mt-1.5 w-2 h-2 rounded-full bg-indigo-500 shrink-0" aria-label="Unread" />}
                    </button>
                  </li>
                );
              })}
            </ul>
            <AdminPagination
              page={page}
              totalPages={totalPages}
              total={matchCount}
              pageSize={pageSize}
              shown={messages.length}
              hrefFor={(n) => href({ page: n })}
              label="Message pages"
            />
          </div>

          {/* Reading pane */}
          <div
            className={`rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 lg:sticky lg:top-4 ${
              selected ? "" : "hidden lg:block"
            }`}
          >
            {selected ? (
              <article className="p-5 sm:p-6">
                <button
                  type="button"
                  onClick={() => setOpenId(null)}
                  className="lg:hidden mb-4 inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300"
                >
                  <ArrowLeftIcon className="w-4 h-4" /> All messages
                </button>
                <header className="flex items-start gap-3">
                  <span className="w-11 h-11 shrink-0 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-bold">
                    {initial(selected.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-base font-extrabold text-slate-900 dark:text-white break-words">{selected.name}</h2>
                    <p className="text-xs text-slate-500 break-all">{selected.email}</p>
                  </div>
                  <time className="shrink-0 text-[11px] text-slate-400 text-right" suppressHydrationWarning>
                    {when(selected.createdAt, true)}
                  </time>
                </header>

                {/* Plain text only - React escapes it; line breaks kept. */}
                <p className="mt-5 text-sm leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words">
                  {selected.message}
                </p>

                <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  {reply && (
                    <a
                      href={reply}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                    >
                      <ArrowUturnLeftIcon className="w-4 h-4" /> Reply by email
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => copyEmail(selected.email)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold"
                  >
                    <ClipboardDocumentIcon className="w-4 h-4" /> Copy email
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      const next = !isRead(selected);
                      setReadLocal((r) => ({ ...r, [selected.id]: next }));
                      void run(() => setMessageReadAction(selected.id, next));
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold disabled:opacity-50"
                  >
                    {isRead(selected) ? <EnvelopeIcon className="w-4 h-4" /> : <EnvelopeOpenIcon className="w-4 h-4" />}
                    {isRead(selected) ? "Mark as unread" : "Mark as read"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => remove(selected)}
                    className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-xs font-bold disabled:opacity-50"
                  >
                    <TrashIcon className="w-4 h-4" /> Delete
                  </button>
                </div>
                <p className="mt-3 text-[11px] text-slate-400">
                  &ldquo;Reply by email&rdquo; opens your email app with the customer&apos;s address and a subject filled in.
                </p>
              </article>
            ) : (
              <div className="p-12 text-center text-xs text-slate-400">
                <EnvelopeOpenIcon className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                Pick a message to read it here.
              </div>
            )}
          </div>
        </div>
      )}

      {capped && (
        <p className="text-[11px] text-slate-400">
          The inbox loads up to {totalCount} messages - some older ones may not be listed. Delete messages you no longer need.
        </p>
      )}
    </div>
  );
}
