import type { ScanIssue } from "./types.js";

/**
 * Stable finding fingerprint aligned with scanner cross-viewport dedupe
 * (`pageUrl|criterion|rule|selector`), excluding viewport so monitoring
 * comparisons stay stable across device runs.
 */
export function issueFingerprint(issue: Pick<
  ScanIssue,
  "pageUrl" | "wcagCriterion" | "axeRuleId" | "customRuleId" | "source" | "selector"
>): string {
  const rule = issue.axeRuleId ?? issue.customRuleId ?? issue.source;
  const page = normalizePageUrl(issue.pageUrl);
  const selector = (issue.selector ?? "").trim();
  return `${page}|${issue.wcagCriterion}|${rule}|${selector}`;
}

export function normalizePageUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    // Drop trailing slash except root
    if (u.pathname.length > 1 && u.pathname.endsWith("/")) {
      u.pathname = u.pathname.slice(0, -1);
    }
    return u.toString();
  } catch {
    return url.trim();
  }
}
