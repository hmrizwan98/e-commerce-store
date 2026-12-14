import "server-only";
import { readNumberedPage } from "./paged-query";
import { FieldPath } from "firebase-admin/firestore";
import { adminDb } from "../admin";
import { docData } from "./utils";
import { safeQuery } from "./safe-query";
import { getCurrentTenant, requireCurrentTenant } from "@/lib/tenant/current";
import type { BlogPost } from "@/types/blog-post";
import { isPublicBlogPost } from "@/lib/blog/visibility";
import { queryPublicBlogPosts, queryPublicBlogPostBySlug } from "./storefront-queries";

const COLLECTION = "blogPosts";

/** Root-level collection (not path-scoped under stores/{id}) - storeId is the tenant
 * boundary here, filtered on every read below. See BlogPost's storeId doc comment. */
export async function getActiveBlogPosts(limit?: number): Promise<BlogPost[]> {
  const tenant = await getCurrentTenant();
  if (!tenant) return [];
  return safeQuery("getActiveBlogPosts", [], () => queryPublicBlogPosts(adminDb(), tenant.id, limit), [limit ?? null]);
}

export async function getBlogPostsByIds(ids: string[]): Promise<BlogPost[]> {
  if (!ids || ids.length === 0) return [];
  const tenant = await getCurrentTenant();
  if (!tenant) return [];
  return safeQuery("getBlogPostsByIds", [], async () => {
    const snap = await adminDb()
      .collection(COLLECTION)
      .where("storeId", "==", tenant.id)
      .where(FieldPath.documentId(), "in", ids.slice(0, 30))
      .get();
    const map = new Map(snap.docs.map((doc) => [doc.id, docData<BlogPost>(doc)]));
    return ids.map((id) => map.get(id)).filter((p): p is BlogPost => Boolean(p && p.storeId === tenant.id && isPublicBlogPost(p)));
  });
}

export async function getBlogPostBySlug(slug: string): Promise<BlogPost | null> {
  const tenant = await getCurrentTenant();
  if (!tenant) return null;
  // Public lookup: drafts, inactive and future-dated posts (and other stores' posts) are "not found".
  return safeQuery("getBlogPostBySlug", null, () => queryPublicBlogPostBySlug(adminDb(), tenant.id, slug), [slug]);
}

// --- Admin ---

/** Returns null if the post doesn't exist OR belongs to a different tenant - callers
 * must treat both cases identically and never fall through to a raw doc(id) write. */
export async function getBlogPostById(id: string): Promise<BlogPost | null> {
  const tenant = await requireCurrentTenant();
  const doc = await adminDb().collection(COLLECTION).doc(id).get();
  const post = docData<BlogPost>(doc);
  if (!post || post.storeId !== tenant.id) return null;
  return post;
}

export interface BlogPostsPageCursor {
  order: number;
  id: string;
}

export interface BlogPostsPage {
  posts: BlogPost[];
  hasMore: boolean;
}

/**
 * Cursor-paginated - `order` is admin-set and defaults to 0 for every new post, so ties are
 * the common case here (not an edge case), unlike a createdAt-millis cursor elsewhere in
 * this codebase. Ordering explicitly by document ID as a tiebreaker (Firestore already
 * appends `__name__` as an implicit final sort/index component to every query, so this
 * doesn't change what the existing `{storeId, order}` index supports) makes the cursor
 * stable: startAfter(order, id) can't skip or duplicate posts that share the same `order`
 * value. Cursors by these two plain, URL-safe values instead of a DocumentSnapshot, which
 * can't be serialized across a Server Component page's searchParams boundary. Fetches
 * `limit + 1` docs so hasMore is known from this same single query - no count query, no
 * offset(), no full-collection read.
 */
export async function getBlogPostsPageForAdmin(opts?: {
  limit?: number;
  startAfter?: BlogPostsPageCursor;
  /** Previous page (cursor = first row of the current page). */
  endBefore?: BlogPostsPageCursor;
  /** 1-based page number - turns on numbered paging (adds one count() query). */
  page?: number;
}): Promise<BlogPostsPage & { total?: number; page?: number; totalPages?: number }> {
  const tenant = await requireCurrentTenant();
  return safeQuery("getBlogPostsPageForAdmin", { posts: [], hasMore: false }, async () => {
    const limit = opts?.limit ?? 20;
    const query: FirebaseFirestore.Query = adminDb()
      .collection(COLLECTION)
      .where("storeId", "==", tenant.id)
      .orderBy("order", "asc")
      .orderBy(FieldPath.documentId(), "asc");

    if (opts?.page == null) {
      let q = query;
      if (opts?.startAfter) q = q.startAfter(opts.startAfter.order, opts.startAfter.id);
      const snap = await q.limit(limit + 1).get();
      const posts = snap.docs
        .slice(0, limit)
        .map((doc) => docData<BlogPost>(doc))
        .filter((p): p is BlogPost => p !== null);
      return { posts, hasMore: snap.docs.length > limit };
    }

    const total = (await query.count().get()).data().count;
    const toCursor = (c?: BlogPostsPageCursor) => (c ? { value: c.order, id: c.id } : undefined);
    const { docs, page, totalPages } = await readNumberedPage(query, {
      total,
      pageSize: limit,
      page: opts.page,
      startAfter: toCursor(opts.startAfter),
      endBefore: toCursor(opts.endBefore),
      toValue: (c) => c.value,
    });
    const posts = docs.map((doc) => docData<BlogPost>(doc)).filter((p): p is BlogPost => p !== null);
    return { posts, hasMore: page < totalPages, total, page, totalPages };
  });
}
