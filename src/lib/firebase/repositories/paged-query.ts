import "server-only";

/** One position in an ordered admin list: the order-by value + document id. */
export interface PageCursor {
  /** string (e.g. nameLower / orderNumber) or millis (timestamps) */
  value: number | string;
  id: string;
}

/**
 * Reads ONE numbered page of an ordered Firestore query as cheaply as possible.
 * `query` must already have its orderBy(field).orderBy(documentId()) applied.
 *
 *  - startAfter cursor (Next)      -> reads one page
 *  - endBefore cursor (Previous)   -> reads one page (limitToLast)
 *  - page 1                         -> reads one page
 *  - last page                      -> reads one page (limitToLast)
 *  - any other page (number jump)   -> offset(): Firestore also bills the
 *                                      skipped rows, so ~page x pageSize reads
 */
export async function readNumberedPage(
  query: FirebaseFirestore.Query,
  opts: {
    total: number;
    pageSize: number;
    page?: number;
    startAfter?: PageCursor;
    endBefore?: PageCursor;
    /** turns a cursor value back into the stored field value (e.g. millis -> Timestamp) */
    toValue: (c: PageCursor) => unknown;
  }
): Promise<{ docs: FirebaseFirestore.QueryDocumentSnapshot[]; page: number; totalPages: number }> {
  const { total, pageSize, toValue } = opts;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1)), totalPages);

  let snap: FirebaseFirestore.QuerySnapshot;
  if (opts.startAfter && page > 1) {
    snap = await query.startAfter(toValue(opts.startAfter), opts.startAfter.id).limit(pageSize).get();
  } else if (opts.endBefore && page > 1) {
    snap = await query.endBefore(toValue(opts.endBefore), opts.endBefore.id).limitToLast(pageSize).get();
  } else if (page > 1 && page === totalPages) {
    snap = await query.limitToLast(total - (page - 1) * pageSize).get();
  } else if (page > 1) {
    snap = await query.offset((page - 1) * pageSize).limit(pageSize).get();
  } else {
    snap = await query.limit(pageSize).get();
  }
  return { docs: snap.docs, page, totalPages };
}

/** URL form of a cursor: "n:<millis>_<id>" or "s:<text>_<id>". */
export function serializePageCursor(c: PageCursor): string {
  return `${typeof c.value === "number" ? "n" : "s"}:${c.value}_${c.id}`;
}

export function parsePageCursor(raw?: string | null): PageCursor | undefined {
  if (!raw) return undefined;
  const [tag, ...rest] = raw.split(":");
  const body = rest.join(":");
  const cut = body.lastIndexOf("_");
  if (cut <= 0) return undefined;
  const value = tag === "n" ? Number(body.slice(0, cut)) : body.slice(0, cut);
  const id = body.slice(cut + 1);
  if (!id || (typeof value === "number" && !Number.isFinite(value))) return undefined;
  return { value, id };
}
