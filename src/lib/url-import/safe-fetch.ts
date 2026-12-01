import "server-only";
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import zlib from "node:zlib";
import { isBlockedHostname, isPublicIp } from "./net-guard";

/**
 * Fetches a merchant-supplied URL from the server without letting it reach anything private
 * (SSRF guard). Every hop - including each redirect - is checked:
 *  - only http/https on the default ports, no user:pass@ in the URL;
 *  - localhost / *.local / *.internal / metadata hosts are refused by name;
 *  - the DNS answer is checked INSIDE the socket's own lookup, so the address we connect to is
 *    exactly the one we validated (no DNS-rebinding window between "check" and "connect");
 *  - responses are size-capped while streaming and the whole request has a hard timeout.
 */

export class UrlImportError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
    this.name = "UrlImportError";
  }
}

export interface SafeResponse {
  url: string;
  status: number;
  contentType: string;
  body: Buffer;
}

const USER_AGENT = "Mozilla/5.0 (compatible; ProductImporter/1.0; +product-import)";
const MAX_REDIRECTS = 5;

/** Local QA only: lets the importer reach a fixture site on 127.0.0.1. Never honoured in production. */
function allowLocalHosts(): boolean {
  return process.env.URL_IMPORT_ALLOW_LOCAL === "1" && process.env.NODE_ENV !== "production" && !process.env.VERCEL;
}

/** Parses and checks a URL's shape (not its address). Throws UrlImportError with a readable reason. */
export function parsePublicUrl(raw: string): URL {
  const text = String(raw ?? "").trim();
  if (!text) throw new UrlImportError("Paste a product link.");
  if (text.length > 2048) throw new UrlImportError("That link is too long.");
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    throw new UrlImportError("That doesn't look like a web link.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new UrlImportError("Only http and https links can be imported.");
  if (url.username || url.password) throw new UrlImportError("Links with a username or password aren't allowed.");
  if (url.port && !(allowLocalHosts() && /^\d+$/.test(url.port)) && url.port !== "80" && url.port !== "443") {
    throw new UrlImportError("Links on unusual ports aren't allowed.");
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!allowLocalHosts()) {
    if (isBlockedHostname(host)) throw new UrlImportError("That address can't be imported from.");
    if (net.isIP(host) && !isPublicIp(host)) throw new UrlImportError("That address can't be imported from.");
  }
  url.hash = "";
  return url;
}

/** DNS lookup that refuses private answers - used as the socket's lookup, so it guards the real connection. */
function guardedLookup(hostname: string, options: dns.LookupOptions, callback: (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void) {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    const list = addresses as dns.LookupAddress[];
    if (!allowLocalHosts() && (!list.length || list.some((a) => !isPublicIp(a.address)))) {
      const e = new Error("blocked-address") as NodeJS.ErrnoException;
      e.code = "EBLOCKED";
      return callback(e, "", 0);
    }
    if (options.all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
}

function requestOnce(url: URL, opts: { accept: string; maxBytes: number; deadline: number }): Promise<SafeResponse & { location?: string }> {
  return new Promise((resolve, reject) => {
    const remaining = opts.deadline - Date.now();
    if (remaining <= 0) return reject(new UrlImportError("The website took too long to answer.", 504));
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(
      url,
      {
        method: "GET",
        lookup: guardedLookup as unknown as typeof dns.lookup,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: opts.accept,
          "Accept-Language": "en-US,en;q=0.9",
          "Accept-Encoding": "gzip, deflate, br",
        },
        timeout: remaining,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = typeof res.headers.location === "string" ? res.headers.location : undefined;
        if (status >= 300 && status < 400 && location) {
          res.resume();
          return resolve({ url: url.toString(), status, contentType: "", body: Buffer.alloc(0), location });
        }
        const declared = Number(res.headers["content-length"]);
        if (Number.isFinite(declared) && declared > opts.maxBytes * 4) {
          res.destroy();
          return reject(new UrlImportError("That page is too large to import.", 413));
        }
        const encoding = String(res.headers["content-encoding"] ?? "").toLowerCase();
        let stream: NodeJS.ReadableStream = res;
        if (encoding === "gzip" || encoding === "x-gzip") stream = res.pipe(zlib.createGunzip());
        else if (encoding === "deflate") stream = res.pipe(zlib.createInflate());
        else if (encoding === "br") stream = res.pipe(zlib.createBrotliDecompress());
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > opts.maxBytes) {
            req.destroy();
            res.destroy();
            reject(new UrlImportError("That page is too large to import.", 413));
            return;
          }
          chunks.push(chunk);
        });
        stream.on("end", () =>
          resolve({ url: url.toString(), status, contentType: String(res.headers["content-type"] ?? "").toLowerCase(), body: Buffer.concat(chunks) })
        );
        stream.on("error", () => reject(new UrlImportError("The website sent a broken response.", 502)));
      }
    );
    req.on("timeout", () => req.destroy(new UrlImportError("The website took too long to answer.", 504)));
    req.on("error", (err: NodeJS.ErrnoException) => {
      if (err instanceof UrlImportError) return reject(err);
      if (err.code === "EBLOCKED") return reject(new UrlImportError("That address can't be imported from."));
      if (err.code === "ENOTFOUND" || err.code === "EAI_AGAIN") return reject(new UrlImportError("That website couldn't be found - check the link.", 404));
      reject(new UrlImportError("Couldn't reach that website.", 502));
    });
    req.end();
  });
}

/** GET with manual, re-validated redirects. Non-2xx answers are returned (status set), not thrown. */
export async function safeFetch(
  rawUrl: string | URL,
  opts: { accept?: string; maxBytes?: number; timeoutMs?: number; deadline?: number } = {}
): Promise<SafeResponse> {
  const deadline = Math.min(opts.deadline ?? Infinity, Date.now() + (opts.timeoutMs ?? 12_000));
  const accept = opts.accept ?? "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8";
  const maxBytes = opts.maxBytes ?? 3 * 1024 * 1024;
  let url = parsePublicUrl(String(rawUrl));
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await requestOnce(url, { accept, maxBytes, deadline });
    if (!res.location) return res;
    let next: URL;
    try {
      next = new URL(res.location, url);
    } catch {
      throw new UrlImportError("The website redirected to a broken link.", 502);
    }
    url = parsePublicUrl(next.toString());
  }
  throw new UrlImportError("The website redirected too many times.", 502);
}

/** Fetches JSON; returns null on any non-2xx / non-JSON answer (used for optional platform APIs). */
export async function safeFetchJson(url: string | URL, opts: { timeoutMs?: number; deadline?: number; maxBytes?: number } = {}): Promise<unknown | null> {
  try {
    const res = await safeFetch(url, { ...opts, accept: "application/json" });
    if (res.status < 200 || res.status >= 300) return null;
    const text = res.body.toString("utf8").trim();
    if (!text.startsWith("{") && !text.startsWith("[")) return null;
    return JSON.parse(text);
  } catch (err) {
    if (err instanceof UrlImportError && err.message === "That address can't be imported from.") throw err;
    return null;
  }
}
