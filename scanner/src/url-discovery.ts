import { gunzipSync } from "node:zlib";

const LOC_RE = /<loc[^>]*>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/loc>/gi;
const SITEMAP_LINE_RE = /^\s*Sitemap:\s*(.+)$/gim;

function hasBinaryOrAssetExtension(url: string): boolean {
  return /\.(pdf|zip|tar|rar|7z|jpg|jpeg|png|gif|webp|svg|ico|bmp|tiff|mp4|webm|mov|mp3|wav|ogg|woff2?|ttf|eot|css|js|mjs|map|json|docx?|xlsx?|pptx?)(\?|$)/i.test(
    url
  );
}

export function normalizePageUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    if ((u.pathname === "" || u.pathname === "/") && !u.search) {
      u.pathname = "/";
    }
    return u.href;
  } catch {
    return null;
  }
}

export function sameOrigin(a: string, b: string): boolean {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
}

export function isLikelyHtmlDocumentUrl(href: string): boolean {
  const n = normalizePageUrl(href);
  if (!n) return false;
  if (hasBinaryOrAssetExtension(n)) return false;
  return true;
}

/** Query keys dropped for crawl de-duplication (lowercase). */
const TRACKING_PARAM_KEYS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "fbclid",
  "gclid",
  "msclkid",
  "_ga",
  "mc_cid",
  "mc_eid",
  "ref",
  "source",
  "affiliate",
]);

/**
 * Hard rejects: admin, REST, Elementor/editor flows, feeds, obvious ajax endpoints, etc.
 */
export function shouldRejectAuditUrl(href: string): boolean {
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return true;
  }

  const path = u.pathname.toLowerCase();
  const search = u.search.toLowerCase();

  if (path.includes("/wp-admin") || path.endsWith("/wp-admin")) return true;
  if (path.includes("wp-login.php")) return true;
  if (path.includes("/wp-json/") || path.endsWith("/wp-json")) return true;
  if (path.includes("xmlrpc.php")) return true;
  if (path.includes("admin-ajax.php")) return true;

  if (path.includes("/feed") || path.endsWith("/feed") || path.endsWith("/feed/")) return true;
  if (search.includes("feed=") || search.includes("rss=")) return true;

  if (search.includes("elementor")) return true;
  if (search.includes("wc-ajax=")) return true;
  if (search.includes("rest_route=")) return true;
  if (search.includes("customize_changeset_uuid")) return true;

  if (search.includes("preview=true") || search.includes("preview_id=") || search.includes("preview_nonce=")) {
    return true;
  }

  if (search.includes("action=elementor") || search.includes("elementor-preview")) return true;

  if (path.includes("/wp-includes/")) return true;
  if (path.includes("/wp-content/cache/")) return true;

  return false;
}

/**
 * Strip tracking/noise query params and return a stable href, or null if the URL should not be audited.
 */
export function canonicalAuditUrl(raw: string): string | null {
  const n = normalizePageUrl(raw);
  if (!n || !isLikelyHtmlDocumentUrl(n)) return null;
  if (shouldRejectAuditUrl(n)) return null;
  try {
    const u = new URL(n);
    for (const k of [...u.searchParams.keys()]) {
      if (TRACKING_PARAM_KEYS.has(k.toLowerCase())) {
        u.searchParams.delete(k);
      }
    }
    u.hash = "";
    const out = u.href;
    if (shouldRejectAuditUrl(out)) return null;
    return out;
  } catch {
    return null;
  }
}

export interface RepresentativeSamplingOptions {
  /** How many URLs to keep per high-churn pattern (products, events, blog posts). Default 1. */
  perDuplicatePattern: number;
}

/**
 * Keep at most `perDuplicatePattern` URLs per duplicate-heavy path family; other paths stay unique.
 */
export function applyRepresentativeSampling(
  canonicalSortedUrls: string[],
  opts: RepresentativeSamplingOptions
): string[] {
  const cap = Math.max(1, Math.min(20, Math.floor(opts.perDuplicatePattern)));
  const counts = new Map<string, number>();
  const out: string[] = [];

  for (const url of canonicalSortedUrls) {
    const bucket = duplicateBucketKey(url);
    const limit = bucketLimit(bucket, cap);
    const used = counts.get(bucket) ?? 0;
    if (used >= limit) continue;
    counts.set(bucket, used + 1);
    out.push(url);
  }
  return out;
}

function duplicateBucketKey(url: string): string {
  try {
    const u = new URL(url);
    const p = (u.pathname.replace(/\/+$/, "") || "/").toLowerCase();

    if (/^\/product\/[^/]+$/.test(p)) return "__product_detail__";
    if (/^\/products\/[^/]+$/.test(p)) return "__product_detail__";
    if (/^\/shop\/[^/]+$/.test(p)) {
      const seg = p.slice("/shop/".length);
      if (["cart", "checkout", "my-account", "account", "wishlist"].includes(seg)) return `__full__:${url}`;
      return "__product_detail__";
    }
    if (/^\/store\/[^/]+$/.test(p)) return "__product_detail__";

    if (/^\/(events?|calendar|programs)\/[^/]+/.test(p)) return "__events_or_series__";

    if (/^\/(blog|news|articles|posts|insights)\/[^/]+$/.test(p)) return "__blog_or_news_post__";

    return `__full__:${url}`;
  } catch {
    return `__full__:${url}`;
  }
}

function bucketLimit(bucket: string, cap: number): number {
  if (
    bucket === "__product_detail__" ||
    bucket === "__events_or_series__" ||
    bucket === "__blog_or_news_post__"
  ) {
    return cap;
  }
  return Number.POSITIVE_INFINITY;
}

export function extractLocHrefs(xml: string): string[] {
  const out: string[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(LOC_RE.source, LOC_RE.flags);
  while ((m = re.exec(xml)) !== null) {
    const inner = m[1]?.replace(/\s+/g, " ").trim();
    if (inner) out.push(inner);
  }
  return out;
}

function isSitemapIndexBody(xml: string): boolean {
  const idxSm = xml.search(/<sitemapindex[\s>]/i);
  const idxUrl = xml.search(/<urlset[\s>]/i);
  if (idxSm === -1) return false;
  if (idxUrl === -1) return true;
  return idxSm < idxUrl;
}

async function fetchBinary(
  url: string,
  init: { headers?: Record<string, string>; signal?: AbortSignal }
): Promise<{ body: Buffer; contentType: string }> {
  const res = await fetch(url, {
    redirect: "follow",
    headers: init.headers,
    signal: init.signal,
  });
  const buf = Buffer.from(await res.arrayBuffer());
  const contentType = res.headers.get("content-type") ?? "";
  return { body: buf, contentType };
}

function decodeSitemapBody(buf: Buffer, url: string, contentType: string): string {
  const gz = url.toLowerCase().endsWith(".gz") || /gzip/i.test(contentType);
  if (gz) {
    try {
      return gunzipSync(buf).toString("utf8");
    } catch {
      return buf.toString("utf8");
    }
  }
  return buf.toString("utf8");
}

export interface SitemapDiscoveryResult {
  pageUrls: string[];
  sitemapDocumentsFetched: number;
  sourcesTried: string[];
}

export interface SitemapDiscoveryOptions {
  seedUrl: string;
  /** Hard cap on distinct page URLs collected from sitemaps. */
  maxPageUrls: number;
  /** Max nested sitemap index / child documents to fetch. */
  maxSitemapDocuments: number;
  requestHeaders?: Record<string, string>;
  userAgent?: string;
  signal?: AbortSignal;
}

/**
 * Discover same-origin page URLs via robots.txt `Sitemap:` lines and common sitemap paths,
 * recursively following sitemap index documents.
 */
export async function discoverUrlsFromSitemaps(opts: SitemapDiscoveryOptions): Promise<SitemapDiscoveryResult> {
  const seed = normalizePageUrl(opts.seedUrl);
  if (!seed) {
    return { pageUrls: [], sitemapDocumentsFetched: 0, sourcesTried: [] };
  }
  const origin = new URL(seed).origin;
  const sourcesTried: string[] = [];
  const pageUrls = new Set<string>();
  const visitedSitemaps = new Set<string>();
  let sitemapDocumentsFetched = 0;

  const headers: Record<string, string> = {
    Accept: "application/xml,text/xml,*/*;q=0.8",
    ...(opts.requestHeaders ?? {}),
  };
  if (opts.userAgent?.trim()) {
    headers["User-Agent"] = opts.userAgent.trim();
  }

  const fetchSitemapXml = async (sitemapUrl: string): Promise<string | null> => {
    if (visitedSitemaps.has(sitemapUrl) || sitemapDocumentsFetched >= opts.maxSitemapDocuments) return null;
    visitedSitemaps.add(sitemapUrl);
    sourcesTried.push(sitemapUrl);
    try {
      const { body, contentType } = await fetchBinary(sitemapUrl, { headers, signal: opts.signal });
      sitemapDocumentsFetched++;
      return decodeSitemapBody(body, sitemapUrl, contentType);
    } catch {
      return null;
    }
  };

  const enqueuePage = (u: string) => {
    const c = canonicalAuditUrl(u);
    if (!c || !sameOrigin(c, seed) || !isLikelyHtmlDocumentUrl(c)) return;
    if (pageUrls.size >= opts.maxPageUrls) return;
    pageUrls.add(c);
  };

  const processSitemapUrl = async (sitemapUrl: string): Promise<void> => {
    const xml = await fetchSitemapXml(sitemapUrl);
    if (!xml || pageUrls.size >= opts.maxPageUrls) return;

    if (isSitemapIndexBody(xml)) {
      const childLocs = extractLocHrefs(xml);
      for (const loc of childLocs) {
        if (sitemapDocumentsFetched >= opts.maxSitemapDocuments || pageUrls.size >= opts.maxPageUrls) break;
        const child = normalizePageUrl(loc);
        if (!child) continue;
        await processSitemapUrl(child);
      }
      return;
    }

    for (const loc of extractLocHrefs(xml)) {
      enqueuePage(loc);
      if (pageUrls.size >= opts.maxPageUrls) break;
    }
  };

  const robotsUrl = `${origin}/robots.txt`;
  try {
    const { body } = await fetchBinary(robotsUrl, { headers, signal: opts.signal });
    sourcesTried.push(robotsUrl);
    const text = body.toString("utf8");
    let rm: RegExpExecArray | null;
    const rre = new RegExp(SITEMAP_LINE_RE.source, SITEMAP_LINE_RE.flags);
    while ((rm = rre.exec(text)) !== null) {
      const loc = normalizePageUrl(rm[1].trim());
      if (loc) await processSitemapUrl(loc);
      if (sitemapDocumentsFetched >= opts.maxSitemapDocuments || pageUrls.size >= opts.maxPageUrls) break;
    }
  } catch {
    sourcesTried.push(robotsUrl + " (failed)");
  }

  const candidates = [
    `${origin}/sitemap.xml`,
    `${origin}/sitemap_index.xml`,
    `${origin}/wp-sitemap.xml`,
    `${origin}/sitemap.xml.gz`,
  ];

  for (const c of candidates) {
    if (pageUrls.size >= opts.maxPageUrls || sitemapDocumentsFetched >= opts.maxSitemapDocuments) break;
    if (visitedSitemaps.has(c)) continue;
    await processSitemapUrl(c);
  }

  const sorted = [...pageUrls].sort((a, b) => a.localeCompare(b));
  return {
    pageUrls: sorted,
    sitemapDocumentsFetched,
    sourcesTried,
  };
}
