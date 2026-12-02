/**
 * Canonical domain identity for Website / monitoring grouping.
 *
 * Policy:
 * - lowercase hostname
 * - strip leading `www.`
 * - https origin only (no path, query, hash, or credentials)
 * - other subdomains stay distinct (blog.example.com ≠ example.com)
 */

export type CanonicalDomain = {
  /** Host key used to group websites (no www). */
  domainKey: string;
  /** Stable origin for Website.baseUrl: https://{domainKey} */
  origin: string;
};

/** Strip a single leading www. label (case-insensitive). */
export function stripWww(hostname: string): string {
  return hostname.replace(/^www\./i, "");
}

/**
 * Parse a URL or bare host into a canonical domain key + https origin.
 * Returns null when the input cannot yield a usable hostname.
 */
export function canonicalizeDomain(input: string): CanonicalDomain | null {
  const raw = (input ?? "").trim();
  if (!raw) return null;

  let hostname = "";
  try {
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw) ? raw : `https://${raw}`;
    const u = new URL(withScheme);
    hostname = u.hostname;
  } catch {
    return null;
  }

  hostname = hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname || hostname === "localhost" || /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
    // Still allow localhost / IP for tests and lab scans — keep as-is without www strip needed.
    if (!hostname) return null;
  }

  const domainKey = stripWww(hostname);
  if (!domainKey) return null;

  return {
    domainKey,
    origin: `https://${domainKey}`,
  };
}

/** Convenience: domain key only. */
export function canonicalizeDomainKey(input: string): string | null {
  return canonicalizeDomain(input)?.domainKey ?? null;
}

/** Convenience: https origin without path. */
export function canonicalizeWebsiteOrigin(input: string): string | null {
  return canonicalizeDomain(input)?.origin ?? null;
}

/**
 * Host variants that may appear in legacy Website.domainName / baseUrl rows
 * for the same canonical key (before www-stripping backfill).
 */
export function domainLookupHosts(domainKey: string): string[] {
  const key = stripWww(domainKey.toLowerCase());
  if (!key) return [];
  return key.startsWith("www.") ? [key] : [key, `www.${key}`];
}
