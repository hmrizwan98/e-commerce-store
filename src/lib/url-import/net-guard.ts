import net from "node:net";

/**
 * Address checks for the URL importer's SSRF guard (pure - unit-tested in scripts/test-url-import.ts).
 * "Public" means routable on the internet: loopback, private, link-local (cloud metadata lives at
 * 169.254.169.254), CGNAT, multicast, reserved and documentation ranges are all refused, for IPv4,
 * IPv6 and IPv4 embedded in IPv6.
 */

const BLOCKED_V4: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

function v4ToInt(ip: string): number {
  return ip.split(".").reduce((n, part) => (n << 8) + Number(part), 0) >>> 0;
}

function isPublicV4(ip: string): boolean {
  const n = v4ToInt(ip);
  return !BLOCKED_V4.some(([base, bits]) => {
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (n & mask) === (v4ToInt(base) & mask);
  });
}

/** Expands an IPv6 address to 8 hextets (handles "::" and a trailing dotted IPv4). */
function expandV6(ip: string): number[] | null {
  let addr = ip.toLowerCase().split("%")[0];
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(addr);
  if (v4) {
    if (!net.isIPv4(v4[1])) return null;
    const n = v4ToInt(v4[1]);
    addr = addr.slice(0, -v4[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const [head, tail] = addr.split("::");
  const h = head ? head.split(":") : [];
  const t = tail !== undefined ? (tail ? tail.split(":") : []) : [];
  const missing = addr.includes("::") ? 8 - h.length - t.length : 0;
  const parts = [...h, ...Array(missing).fill("0"), ...t];
  if (parts.length !== 8) return null;
  const nums = parts.map((p) => parseInt(p || "0", 16));
  return nums.some((x) => !Number.isFinite(x) || x < 0 || x > 0xffff) ? null : nums;
}

function isPublicV6(ip: string): boolean {
  const p = expandV6(ip);
  if (!p) return false;
  const embeddedV4 = (hi: number, lo: number) => `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
  if (p.every((x) => x === 0)) return false; // ::
  if (p.slice(0, 7).every((x) => x === 0) && p[7] === 1) return false; // ::1
  // IPv4-mapped ::ffff:a.b.c.d and IPv4-compatible ::a.b.c.d -> judge the IPv4 inside.
  if (p.slice(0, 5).every((x) => x === 0) && (p[5] === 0xffff || p[5] === 0)) return isPublicV4(embeddedV4(p[6], p[7]));
  // NAT64 64:ff9b::/96 -> the embedded IPv4.
  if (p[0] === 0x64 && p[1] === 0xff9b && p.slice(2, 6).every((x) => x === 0)) return isPublicV4(embeddedV4(p[6], p[7]));
  // 6to4 2002::/16 embeds an IPv4 in hextets 1-2.
  if (p[0] === 0x2002) return isPublicV4(embeddedV4(p[1], p[2]));
  if ((p[0] & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
  if ((p[0] & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
  if ((p[0] & 0xffc0) === 0xfec0) return false; // fec0::/10 site-local (deprecated)
  if ((p[0] & 0xff00) === 0xff00) return false; // multicast
  if (p[0] === 0x2001 && p[1] === 0x0db8) return false; // documentation
  if (p[0] === 0x0100 && p.slice(1, 4).every((x) => x === 0)) return false; // discard-only
  return true;
}

export function isPublicIp(ip: string): boolean {
  const addr = ip.replace(/^\[|\]$/g, "");
  if (net.isIPv4(addr)) return isPublicV4(addr);
  if (net.isIPv6(addr)) return isPublicV6(addr);
  return false;
}

/** Host names that must never be fetched, whatever they resolve to. */
export function isBlockedHostname(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".lan") || h.endsWith(".home.arpa")) return true;
  if (h === "metadata" || h === "metadata.google.internal" || h === "instance-data") return true;
  // A bare single label ("intranet") only resolves on private networks.
  if (!h.includes(".") && !net.isIP(h)) return true;
  // Decimal / hex / octal IPv4 forms ("2130706433", "0x7f.1") are refused outright.
  if (/^(0x[0-9a-f]+|\d+)(\.(0x[0-9a-f]+|\d+)){0,3}$/i.test(h) && !net.isIPv4(h)) return true;
  return false;
}
