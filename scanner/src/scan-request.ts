import type { ScanOptions } from "./scan-runner.js";

const WAITS = new Set(["commit", "domcontentloaded", "load", "networkidle"]);

function parseWaitUntil(v: unknown): ScanOptions["navigationWaitUntil"] | undefined {
  if (typeof v !== "string" || !WAITS.has(v)) return undefined;
  return v as ScanOptions["navigationWaitUntil"];
}

function parseHeaders(v: unknown): Record<string, string> | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (typeof val === "string" && k.trim() && val.length > 0) {
      out[k.trim()] = val;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

/** Maps JSON POST body fields into `runScan` options (Cloudflare / WAF / tuning). */
export function runScanOptionsFromBody(
  url: string,
  body: Record<string, unknown> | undefined,
  extras?: Pick<ScanOptions, "onProgress">
): ScanOptions {
  const b = body ?? {};
  const navMs = typeof b.navigationTimeoutMs === "number" ? b.navigationTimeoutMs : undefined;
  const reloadMs = typeof b.reloadTimeoutMs === "number" ? b.reloadTimeoutMs : undefined;
  return {
    url,
    captureScreenshots: b.captureScreenshots === true,
    maxScreenshotIssues:
      typeof b.maxScreenshotIssues === "number" &&
      Number.isFinite(b.maxScreenshotIssues) &&
      b.maxScreenshotIssues >= 1 &&
      b.maxScreenshotIssues <= 200
        ? Math.floor(b.maxScreenshotIssues)
        : undefined,
    navigationWaitUntil: parseWaitUntil(b.navigationWaitUntil),
    navigationTimeoutMs: navMs !== undefined && navMs >= 5000 && navMs <= 180_000 ? navMs : undefined,
    reloadTimeoutMs: reloadMs !== undefined && reloadMs >= 5000 && reloadMs <= 180_000 ? reloadMs : undefined,
    extraHeaders: parseHeaders(b.extraHeaders),
    userAgent: typeof b.userAgent === "string" && b.userAgent.trim() ? b.userAgent.trim() : undefined,
    pleskInterstitialBypass: b.pleskInterstitialBypass === false ? false : undefined,
    pleskTrustTechnicalDomain: b.pleskTrustTechnicalDomain === false ? false : undefined,
    crawlSite: b.crawlSite === false ? false : undefined,
    maxPages:
      typeof b.maxPages === "number" && Number.isFinite(b.maxPages) && b.maxPages >= 1 && b.maxPages <= 500
        ? Math.floor(b.maxPages)
        : undefined,
    followInPageLinks: b.followInPageLinks === true ? true : undefined,
    crawlSamplePerDuplicatePattern:
      typeof b.crawlSamplePerDuplicatePattern === "number" &&
      Number.isFinite(b.crawlSamplePerDuplicatePattern) &&
      b.crawlSamplePerDuplicatePattern >= 1 &&
      b.crawlSamplePerDuplicatePattern <= 20
        ? Math.floor(b.crawlSamplePerDuplicatePattern)
        : undefined,
    maxSitemapDocuments:
      typeof b.maxSitemapDocuments === "number" &&
      Number.isFinite(b.maxSitemapDocuments) &&
      b.maxSitemapDocuments >= 1 &&
      b.maxSitemapDocuments <= 200
        ? Math.floor(b.maxSitemapDocuments)
        : undefined,
    preferHighValuePages: b.preferHighValuePages === false ? false : undefined,
    settleQuietMs:
      typeof b.settleQuietMs === "number" &&
      Number.isFinite(b.settleQuietMs) &&
      b.settleQuietMs >= 100 &&
      b.settleQuietMs <= 5_000
        ? Math.floor(b.settleQuietMs)
        : undefined,
    settleMaxMs:
      typeof b.settleMaxMs === "number" &&
      Number.isFinite(b.settleMaxMs) &&
      b.settleMaxMs >= 500 &&
      b.settleMaxMs <= 60_000
        ? Math.floor(b.settleMaxMs)
        : undefined,
    axeIncludeBestPractice: b.axeIncludeBestPractice === true ? true : undefined,
    deepAuditPacks: b.deepAuditPacks === true ? true : undefined,
    includeWcagPrincipleChecklists: b.includeWcagPrincipleChecklists === false ? false : undefined,
    includeWcag22NewStubs: b.includeWcag22NewStubs === false ? false : undefined,
    wcagConformanceScope:
      b.wcagConformanceScope === "A+AA+AAA" || b.wcagConformanceScope === "A+AA"
        ? b.wcagConformanceScope
        : undefined,
    ...extras,
  };
}
