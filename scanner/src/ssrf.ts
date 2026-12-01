import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export class SsrfBlockedError extends Error {
  readonly code = "SSRF_BLOCKED";
  constructor(message: string) {
    super(message);
    this.name = "SsrfBlockedError";
  }
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.goog",
  "metadata",
  "kubernetes.default",
  "kubernetes.default.svc",
]);

const BLOCKED_HOSTNAME_SUFFIXES = [".localhost", ".local", ".internal", ".intranet", ".corp", ".lan"];

const CLOUD_METADATA_HOSTS = new Set([
  "169.254.169.254",
  "169.254.170.2",
  "metadata.google.internal",
  "[fd00:ec2::254]",
]);

function normalizeHostname(hostname: string): string {
  let h = hostname.trim().toLowerCase();
  if (h.startsWith("[") && h.endsWith("]")) {
    h = h.slice(1, -1);
  }
  if (h.endsWith(".")) h = h.slice(0, -1);
  return h;
}

/** IPv4 dotted-quad → unsigned 32-bit. */
function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return null;
    const o = Number(p);
    if (o < 0 || o > 255) return null;
    n = (n << 8) + o;
  }
  return n >>> 0;
}

function inCidrV4(ip: string, base: string, prefix: number): boolean {
  const a = ipv4ToInt(ip);
  const b = ipv4ToInt(base);
  if (a === null || b === null) return false;
  const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  return (a & mask) === (b & mask);
}

export function isBlockedIpv4(ip: string): boolean {
  if (CLOUD_METADATA_HOSTS.has(ip)) return true;
  if (inCidrV4(ip, "0.0.0.0", 8)) return true; // "this" network
  if (inCidrV4(ip, "10.0.0.0", 8)) return true;
  if (inCidrV4(ip, "100.64.0.0", 10)) return true; // CGNAT
  if (inCidrV4(ip, "127.0.0.0", 8)) return true;
  if (inCidrV4(ip, "169.254.0.0", 16)) return true; // link-local / metadata
  if (inCidrV4(ip, "172.16.0.0", 12)) return true;
  if (inCidrV4(ip, "192.168.0.0", 16)) return true;
  if (inCidrV4(ip, "192.0.0.0", 24)) return true;
  if (inCidrV4(ip, "192.0.2.0", 24)) return true; // TEST-NET-1
  if (inCidrV4(ip, "198.18.0.0", 15)) return true; // benchmarking
  if (inCidrV4(ip, "198.51.100.0", 24)) return true;
  if (inCidrV4(ip, "203.0.113.0", 24)) return true;
  if (inCidrV4(ip, "224.0.0.0", 4)) return true; // multicast
  if (inCidrV4(ip, "240.0.0.0", 4)) return true; // reserved
  if (ip === "255.255.255.255") return true;
  return false;
}

/** Basic IPv6 unique-local / loopback / link-local / IPv4-mapped checks. */
export function isBlockedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === "::" || normalized === "::1") return true;
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // ULA
  if (normalized.startsWith("fe8") || normalized.startsWith("fe9") || normalized.startsWith("fea") || normalized.startsWith("feb")) {
    return true; // fe80::/10 link-local
  }
  if (normalized === "fd00:ec2::254") return true;
  // IPv4-mapped ::ffff:x.x.x.x
  const mapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped && isBlockedIpv4(mapped[1])) return true;
  const mappedHex = normalized.match(/^::ffff:([0-9a-f:.]+)$/i);
  if (mappedHex) {
    // leave non-dotted forms; still block common metadata
    if (normalized.includes("169.254")) return true;
  }
  return false;
}

export function isBlockedIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return isBlockedIpv4(ip);
  if (version === 6) return isBlockedIpv6(ip);
  return true;
}

export function isBlockedHostname(hostname: string): boolean {
  const h = normalizeHostname(hostname);
  if (!h) return true;
  if (BLOCKED_HOSTNAMES.has(h)) return true;
  if (CLOUD_METADATA_HOSTS.has(h)) return true;
  for (const suffix of BLOCKED_HOSTNAME_SUFFIXES) {
    if (h.endsWith(suffix)) return true;
  }
  const ipVersion = isIP(h);
  if (ipVersion && isBlockedIp(h)) return true;
  return false;
}

export interface SafeUrlOptions {
  /** When true, also follow redirect Location headers (HEAD/GET) up to maxRedirects. */
  followRedirects?: boolean;
  maxRedirects?: number;
  /** Timeout for redirect probe (ms). */
  redirectProbeTimeoutMs?: number;
  /** Allow http in addition to https (default true for scanning public sites). */
  allowHttp?: boolean;
}

function parseHttpUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new SsrfBlockedError("Invalid URL");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new SsrfBlockedError("Only http and https URLs are allowed");
  }
  if (u.username || u.password) {
    throw new SsrfBlockedError("URLs with embedded credentials are not allowed");
  }
  return u;
}

async function resolveAndAssertHost(hostname: string): Promise<string[]> {
  if (isBlockedHostname(hostname)) {
    throw new SsrfBlockedError(`Host "${hostname}" is not allowed (SSRF policy)`);
  }
  const ipLiteral = isIP(normalizeHostname(hostname));
  if (ipLiteral) {
    if (isBlockedIp(normalizeHostname(hostname))) {
      throw new SsrfBlockedError(`IP "${hostname}" is not allowed (SSRF policy)`);
    }
    return [normalizeHostname(hostname)];
  }
  let records: { address: string; family: number }[];
  try {
    records = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new SsrfBlockedError(`DNS lookup failed for host "${hostname}"`);
  }
  if (!records.length) {
    throw new SsrfBlockedError(`No DNS records for host "${hostname}"`);
  }
  for (const r of records) {
    if (isBlockedIp(r.address)) {
      throw new SsrfBlockedError(
        `Host "${hostname}" resolves to blocked address ${r.address} (SSRF policy)`
      );
    }
  }
  return records.map((r) => r.address);
}

/**
 * Validate a scan target URL against SSRF policy (scheme, hostname denylist, DNS→IP checks).
 * Throws {@link SsrfBlockedError} when unsafe.
 */
export async function assertSafeScanUrl(raw: string, opts?: SafeUrlOptions): Promise<string> {
  const allowHttp = opts?.allowHttp !== false;
  const u = parseHttpUrl(raw);
  if (!allowHttp && u.protocol === "http:") {
    throw new SsrfBlockedError("HTTP URLs are disabled by policy");
  }
  await resolveAndAssertHost(u.hostname);

  if (opts?.followRedirects) {
    return assertSafeScanUrlWithRedirects(u.href, opts);
  }
  return u.href;
}

/**
 * Probe redirects with redirect:manual and re-validate each Location hop (best-effort for Phase 2).
 * Note: Playwright may still follow additional redirects at crawl time; workers should re-check
 * discovered same-origin URLs separately in later hardening.
 */
export async function assertSafeScanUrlWithRedirects(
  raw: string,
  opts?: SafeUrlOptions
): Promise<string> {
  const maxRedirects = opts?.maxRedirects ?? 5;
  const timeoutMs = opts?.redirectProbeTimeoutMs ?? 8_000;
  let current = (await assertSafeScanUrl(raw, { ...opts, followRedirects: false })).toString();

  for (let i = 0; i < maxRedirects; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetch(current, {
        method: "HEAD",
        redirect: "manual",
        signal: controller.signal,
        headers: { "User-Agent": "OpenA11y-SSRF-Probe/0.1" },
      });
    } catch {
      // HEAD may fail on some hosts; try GET without body consumption beyond headers
      try {
        res = await fetch(current, {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: { "User-Agent": "OpenA11y-SSRF-Probe/0.1" },
        });
      } catch {
        clearTimeout(timer);
        // Probe failed — seed URL already DNS-validated; allow enqueue
        return current;
      }
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return current;
      let next: URL;
      try {
        next = new URL(loc, current);
      } catch {
        throw new SsrfBlockedError("Redirect Location is not a valid URL");
      }
      current = await assertSafeScanUrl(next.href, { ...opts, followRedirects: false });
      continue;
    }
    return current;
  }
  throw new SsrfBlockedError(`Too many redirects (max ${maxRedirects})`);
}

/** Sync-shaped helper for callers that only have a string and want null on failure. */
export async function validateScanTargetUrl(
  raw: unknown,
  opts?: SafeUrlOptions
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ok: false, error: "Provide a valid `url` (http/https)." };
  }
  try {
    const url = await assertSafeScanUrl(raw, { followRedirects: true, ...opts });
    return { ok: true, url };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { ok: false, error: message };
  }
}
