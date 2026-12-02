import { getRuleById } from "./wcag-registry.js";
import { issueFingerprint } from "./fingerprint.js";
import { recommendationsFromReport } from "./recommendations.js";
import { isConsentBannerFinding } from "./consent-banner.js";
import { actionableIssues, findingsHealthBreakdown } from "./scoring.js";
import { buildWcagCoverageMatrix } from "./wcag-coverage.js";
import type { ServiceRecommendation } from "./sales.js";
import type { ScanIssue, ScanReport, WcagCoverageMatrix } from "./types.js";

const IMPACT_ORDER = { critical: 0, serious: 1, moderate: 2, minor: 3 } as const;

export type SalesImpactKey = keyof typeof IMPACT_ORDER;

export interface SalesSeverityBreakdown {
  critical: number;
  serious: number;
  moderate: number;
  minor: number;
}

export interface SalesBarrier {
  key: string;
  wcagCriterion: string;
  impact: SalesImpactKey;
  occurrenceCount: number;
  pageCount: number;
  /** Plain-language visitor impact for sales conversations. */
  visitorImpact: string;
  ruleName?: string;
  axeRuleId?: string;
}

export interface SalesScreenshotEvidence {
  issueId: string;
  impact: SalesImpactKey;
  wcagCriterion: string;
  pageUrl: string;
  viewport?: string;
  selector?: string;
  visitorImpact: string;
  screenshotBase64: string;
}

export interface SalesScanBrief {
  targetUrl: string;
  score: number | null;
  scoreDisclaimer: string;
  /** Extra honesty when critical/serious density capped or surcharged the score. */
  scoreHonestyNote?: string;
  /** True when ≥2 distinct critical/serious rule families, or critical capped the score. */
  highSeverityDensity?: boolean;
  methodologyDisclaimer: string;
  /** Honest crawl/coverage line for the snapshot. */
  coverageNote: string;
  occurrenceCount: number;
  uniqueFindingCount: number;
  uniqueRuleCount: number;
  severity: SalesSeverityBreakdown;
  pagesTouched: number;
  crawlSummary: ScanReport["crawlSummary"] | null;
  topBarriers: SalesBarrier[];
  screenshots: SalesScreenshotEvidence[];
  screenshotCaptureEnabled: boolean;
  recommendations: ServiceRecommendation[];
  contrastFalsePositivesSuppressed?: number;
  /** CMP / cookie-banner nodes omitted from score and primary barriers. */
  consentBannerFindingsExcluded?: number;
  /** Full SC coverage roll-up (every registry criterion accounted for). */
  coverageMatrix: WcagCoverageMatrix;
}

function visitorImpactFor(issue: Pick<ScanIssue, "wcagCriterion" | "actualBehavior" | "axeRuleId">): string {
  const rule = getRuleById(issue.wcagCriterion);
  if (rule?.uxEvaluationFocus?.[0]) {
    return rule.uxEvaluationFocus[0];
  }
  if (rule?.officialSummary) {
    return rule.officialSummary;
  }
  const behavior = (issue.actualBehavior ?? "").trim();
  if (behavior) {
    return behavior.length > 180 ? `${behavior.slice(0, 177)}…` : behavior;
  }
  return `Visitors may hit barriers related to WCAG ${issue.wcagCriterion}.`;
}

function impactOf(issue: ScanIssue): SalesImpactKey {
  return IMPACT_ORDER[issue.impact as SalesImpactKey] != null
    ? (issue.impact as SalesImpactKey)
    : "moderate";
}

function coverageNoteFor(report: ScanReport): string {
  const crawl = report.crawlSummary;
  if (!crawl) {
    return "Automated sample of this URL only — not a full-site or full-WCAG audit.";
  }
  const scanned = crawl.pagesScanned;
  const found = crawl.sitemapUrlsFound;
  const queued = crawl.urlsQueuedForAudit ?? scanned;
  const sample =
    typeof found === "number" && found > scanned
      ? `Checked ${scanned} page${scanned === 1 ? "" : "s"} after representative sampling (site map listed ${found} URL${found === 1 ? "" : "s"}; ${queued} queued for audit).`
      : `Checked ${scanned} page${scanned === 1 ? "" : "s"}${
          found ? ` (site map listed ${found} URL${found === 1 ? "" : "s"})` : ""
        }.`;
  return `${sample} Template de-duplication and automated rules cover only a subset of WCAG — not a conformance certificate.`;
}

/**
 * Sales-oriented projection of a full scanner report (same jobs/findings/artifacts).
 * Caps screenshot payloads for dashboard transfer while keeping real JPEG evidence.
 */
export function buildSalesScanBrief(
  report: ScanReport,
  opts?: { maxScreenshots?: number; maxBarriers?: number; storedScore?: number | null }
): SalesScanBrief {
  // Double-filter CMP chrome so older reportJson (pre-dismiss / pre-ancestry) cannot
  // populate Proof barriers even when stored issue rows still mention the banner.
  const actionable = actionableIssues(report)
    .filter((i) => i.status === "fail" || i.status === "warning")
    .filter((i) => !isConsentBannerFinding(i));
  const consentExcludedFromReport =
    typeof report.consentBannerFindingsExcluded === "number" ? report.consentBannerFindingsExcluded : 0;
  const consentExcludedFromHeuristics = report.issues.filter(
    (i) => i.source !== "manual_template" && isConsentBannerFinding(i)
  ).length;
  const consentBannerFindingsExcluded = Math.max(
    consentExcludedFromReport,
    consentExcludedFromHeuristics
  );
  const severity: SalesSeverityBreakdown = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  const fingerprints = new Set<string>();
  const rules = new Set<string>();
  const pages = new Set<string>();

  for (const issue of actionable) {
    severity[impactOf(issue)] += 1;
    fingerprints.add(issueFingerprint(issue));
    rules.add(issue.axeRuleId ?? issue.customRuleId ?? `${issue.source}:${issue.wcagCriterion}`);
    if (issue.pageUrl) pages.add(issue.pageUrl);
  }

  /** One talking point per WCAG criterion (worst impact wins; occurrences roll up). */
  const barrierMap = new Map<
    string,
    {
      wcagCriterion: string;
      impact: SalesImpactKey;
      occurrenceCount: number;
      pages: Set<string>;
      visitorImpact: string;
      ruleName?: string;
      axeRuleId?: string;
      ruleIds: Set<string>;
    }
  >();

  for (const issue of actionable) {
    const key = issue.wcagCriterion;
    const existing = barrierMap.get(key);
    const impact = impactOf(issue);
    const ruleId = issue.axeRuleId ?? issue.customRuleId ?? issue.source;
    if (!existing) {
      const rule = getRuleById(issue.wcagCriterion);
      barrierMap.set(key, {
        wcagCriterion: issue.wcagCriterion,
        impact,
        occurrenceCount: 1,
        pages: new Set(issue.pageUrl ? [issue.pageUrl] : []),
        visitorImpact: visitorImpactFor(issue),
        ruleName: rule?.name,
        axeRuleId: issue.axeRuleId,
        ruleIds: new Set([ruleId]),
      });
    } else {
      existing.occurrenceCount += 1;
      existing.ruleIds.add(ruleId);
      if (issue.pageUrl) existing.pages.add(issue.pageUrl);
      if (IMPACT_ORDER[impact] < IMPACT_ORDER[existing.impact]) {
        existing.impact = impact;
        existing.visitorImpact = visitorImpactFor(issue);
        existing.axeRuleId = issue.axeRuleId ?? existing.axeRuleId;
      }
    }
  }

  const maxBarriers = opts?.maxBarriers ?? 8;
  const topBarriers: SalesBarrier[] = [...barrierMap.entries()]
    .map(([key, row]) => ({
      key,
      wcagCriterion: row.wcagCriterion,
      impact: row.impact,
      occurrenceCount: row.occurrenceCount,
      pageCount: row.pages.size,
      visitorImpact: row.visitorImpact,
      ruleName: row.ruleName,
      axeRuleId: row.axeRuleId,
    }))
    .sort((a, b) => {
      const impactDelta = IMPACT_ORDER[a.impact] - IMPACT_ORDER[b.impact];
      if (impactDelta !== 0) return impactDelta;
      return b.occurrenceCount - a.occurrenceCount;
    })
    .slice(0, maxBarriers);

  const maxShots = opts?.maxScreenshots ?? 24;
  const withShots = actionable
    .filter((i) => typeof i.screenshotBase64 === "string" && i.screenshotBase64.length > 32)
    .sort((a, b) => IMPACT_ORDER[impactOf(a)] - IMPACT_ORDER[impactOf(b)]);

  /** One proof image per WCAG criterion (highest-impact shot wins). */
  const shotByCriterion = new Map<string, ScanIssue>();
  for (const issue of withShots) {
    if (!shotByCriterion.has(issue.wcagCriterion)) {
      shotByCriterion.set(issue.wcagCriterion, issue);
    }
  }

  const screenshots: SalesScreenshotEvidence[] = [...shotByCriterion.values()]
    .slice(0, maxShots)
    .map((issue) => ({
      issueId: issue.id,
      impact: impactOf(issue),
      wcagCriterion: issue.wcagCriterion,
      pageUrl: issue.pageUrl,
      viewport: issue.viewport,
      selector: issue.selector,
      visitorImpact: visitorImpactFor(issue),
      screenshotBase64: issue.screenshotBase64!,
    }));

  const breakdown = findingsHealthBreakdown(report);
  const computed = breakdown.score;
  const score =
    typeof opts?.storedScore === "number" && Number.isFinite(opts.storedScore)
      ? Math.round(opts.storedScore)
      : computed;

  return {
    targetUrl: report.targetUrl,
    score,
    scoreDisclaimer:
      "Automated health from observed A/AA axe/custom findings on this sample (SCORE_VERSION 5) — not a WCAG conformance certificate or legal determination. Critical/serious findings weigh more and can cap the number; passed checks never inflate it. Untested criteria, AAA-only automated rows, and cookie/consent CMP banners are not counted as score failures.",
    scoreHonestyNote: breakdown.honestyNote,
    highSeverityDensity: breakdown.highSeverityDensity || undefined,
    methodologyDisclaimer:
      "We dismiss cookie/consent banners (Accept), then run axe-core (A/AA, plus AAA tags when scoped), custom DOM heuristics, and a reflow pass on a representative page sample. Cookie/consent-management banners are out of scope for the health score and Proof. Primary health uses A/AA findings; AAA automated hits may still appear as talking points. Most WCAG success criteria still need manual/AT evidence.",
    coverageNote: coverageNoteFor(report),
    occurrenceCount: actionable.length,
    uniqueFindingCount: fingerprints.size,
    uniqueRuleCount: rules.size,
    severity,
    pagesTouched: pages.size || report.crawlSummary?.pagesScanned || 1,
    crawlSummary: report.crawlSummary ?? null,
    topBarriers,
    screenshots,
    screenshotCaptureEnabled: withShots.length > 0 || actionable.some((i) => i.screenshotBase64 != null),
    recommendations: recommendationsFromReport(report),
    contrastFalsePositivesSuppressed: report.contrastFalsePositivesSuppressed,
    consentBannerFindingsExcluded:
      consentBannerFindingsExcluded > 0 ? consentBannerFindingsExcluded : undefined,
    coverageMatrix: buildWcagCoverageMatrix(report),
  };
}
