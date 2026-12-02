import type { AccessibilityStandard, ScanPresetId } from "@global-wcag/shared";

/**
 * Default sales portal/API depth — fast demo crawl (home + up to 4 more pages).
 * Deep full-site audits use `COMPREHENSIVE` or `INTERNAL_DEEP` (or Home / CUSTOM) explicitly —
 * never swap the sales default to 150 by accident.
 */
export const SALES_DEFAULT_PRESET: ScanPresetId = "QUICK";

/**
 * Default standard for sales scans: WCAG 2.2 A + AA + applicable AAA
 * (mapped to scanner scope A+AA+AAA).
 */
export const SALES_DEFAULT_STANDARD: AccessibilityStandard = "WCAG22_AAA";

/**
 * How many URLs to keep per high-churn sitemap pattern (products/events/blog).
 * Sales demo (QUICK) keeps one exemplar so the 5-page budget stays useful.
 */
export function salesCrawlSamplePerPattern(preset: ScanPresetId): number {
  if (preset === "INTERNAL_DEEP") return 5;
  if (preset === "COMPREHENSIVE") return 5;
  if (preset === "STANDARD_SALES") return 3;
  if (preset === "CUSTOM") return 5;
  return 1; // QUICK — sales demo
}

/**
 * Derive a readable business name from a validated website URL hostname
 * when the sales form does not supply one.
 */
export function businessNameFromWebsiteUrl(websiteUrl: string): string {
  try {
    const host = new URL(websiteUrl).hostname.replace(/^www\./i, "");
    if (!host) return "Prospect website";
    const base = host.split(".")[0] || host;
    const spaced = base.replace(/[-_]+/g, " ").trim();
    if (!spaced) return host;
    return spaced.replace(/\b\w/g, (c) => c.toUpperCase());
  } catch {
    return "Prospect website";
  }
}
