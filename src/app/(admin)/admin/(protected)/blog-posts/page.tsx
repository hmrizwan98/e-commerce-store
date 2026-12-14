import React from "react";
import Link from "next/link";
import { getBlogPostsPageForAdmin, type BlogPostsPageCursor } from "@/lib/firebase/repositories/blog-posts";
import BlogPostsList from "./BlogPostsList";
import AdminPagination from "@/components/admin/AdminPagination";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

/** URL cursor "<order>_<id>" for the neighbour pages (cheap reads). */
function parseCursor(raw?: string): BlogPostsPageCursor | undefined {
  if (!raw) return undefined;
  const cut = raw.indexOf("_");
  const order = Number(raw.slice(0, cut));
  const id = raw.slice(cut + 1);
  return cut > 0 && Number.isFinite(order) && id ? { order, id } : undefined;
}

export default async function AdminBlogPostsPage({
  searchParams,
}: {
  searchParams: { page?: string; after?: string; before?: string };
}) {
  const requestedPage = Math.max(1, parseInt(searchParams.page ?? "1", 10) || 1);
  const res = await getBlogPostsPageForAdmin({
    limit: PAGE_SIZE,
    page: requestedPage,
    startAfter: requestedPage > 1 ? parseCursor(searchParams.after) : undefined,
    endBefore: requestedPage > 1 ? parseCursor(searchParams.before) : undefined,
  });
  const { posts } = res;
  const total = res.total ?? posts.length;
  const page = res.page ?? 1;
  const totalPages = res.totalPages ?? 1;

  const cursorOf = (p?: (typeof posts)[number]) => (p ? `${p.order}_${p.id}` : undefined);
  const hrefForPage = (n: number) => {
    const sp = new URLSearchParams();
    if (n > 1) sp.set("page", String(n));
    if (n === page + 1 && posts.length) sp.set("after", cursorOf(posts[posts.length - 1])!);
    if (n === page - 1 && n > 1 && posts.length) sp.set("before", cursorOf(posts[0])!);
    const qs = sp.toString();
    return `/admin/blog-posts${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="space-y-6 pb-24">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-50 dark:bg-primary-950/40 border border-primary-200 dark:border-primary-800/60 text-primary-600 dark:text-primary-400 text-xs font-semibold uppercase tracking-wider mb-2">
            📝 Editorial & News
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Blog Posts
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">Posts shown in the homepage &quot;Latest blog&quot; section and the blog directory.</p>
        </div>
        <Link
          prefetch={false}
          href={"/admin/blog-posts/new" as any}
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-primary-6000 hover:bg-primary-700 text-white text-sm font-semibold shadow-lg shadow-primary-500/20 transition-all hover:scale-[1.02]"
        >
          + Add post
        </Link>
      </div>

      <BlogPostsList posts={posts} />

      <AdminPagination
        bare
        page={page}
        totalPages={totalPages}
        total={total}
        pageSize={PAGE_SIZE}
        shown={posts.length}
        hrefFor={hrefForPage}
        label="Blog post pages"
      />
    </div>
  );
}
