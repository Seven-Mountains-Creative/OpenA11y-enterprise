import { isConsentBannerFinding } from "./consent-banner.js";
import type { ScanIssue, ScanReport } from "./types.js";

/**
 * Rows from axe/custom heuristics used for health score / sales barriers / exec PDF.
 * Excludes governance checklist templates and consent-management / cookie-banner nodes
 * (CMP widgets are out of scope for prospect scoring).
 */
export function actionableIssues(report: ScanReport): ScanIssue[] {
  return report.issues.filter(
    (i) => i.source !== "manual_template" && !isConsentBannerFinding(i)
  );
}

/** A/AA automated rows that drive the primary sales health number. */
export function scoreableIssues(report: ScanReport): ScanIssue[] {
  return actionableIssues(report).filter((i) => {
    const level = (i.level || "").toUpperCase();
    // AAA axe rules (e.g. color-contrast-enhanced / 1.4.6) stay in the report and
    // talking points, but must not floor the primary health score on COMPREHENSIVE AAA runs.
    return level !== "AAA";
  });
}

/**
 * Heuristic accessibility health score (0–100).
 * Versioned for historical configs — bump SCORE_VERSION when weights change.
 *
 * v1: criterion roll-up that treated every untested (needs_review) SC as ~40% —
 *     sales briefs looked “broken” (~43) even with few automated fails.
 * v2: findings-based automated health — only deduct for observed axe/custom
 *     fail/warning rows; untested manual criteria do not tank the score.
 * v3: consent-management / cookie-banner CMP nodes excluded from deductions.
 * v4: primary score uses A/AA findings only — AAA automated rows (1.4.6 etc.)
 *     remain visible in barriers/Proof but do not crush the health number.
 * v5: severity-weighted sales health — heavier critical/serious penalties, score
 *     ceilings when critical/serious are present, high-severity density surcharge.
 *     Passes never inflate the score; sparse critical findings can no longer look “healthy”.
 */
export const SCORE_VERSION = 5;

const IMPACT_PENALTY: Record<string, number> = {
  critical: 24,
  serious: 14,
  moderate: 5,
  minor: 2,
};

/** Maximum achievable score once that severity appears among scoreable findings. */
const SEVERITY_CEILING = {
  critical: 58,
  serious: 80,
  none: 96,
} as const;

const REPEAT_FACTOR = 0.18;
const RULE_CAP_MULTIPLIER = 2.5;
/** Extra deduction per additional unique critical/serious rule family after the first. */
const HIGH_SEVERITY_DENSITY_SURCHARGE = 7;
const CLEAN_AUTOMATED_SCORE = 94;
const SCORE_FLOOR = 12;

export type ImpactKey = "critical" | "serious" | "moderate" | "minor";

function impactOf(issue: ScanIssue): ImpactKey {
  return IMPACT_PENALTY[issue.impact] != null ? (issue.impact as ImpactKey) : "moderate";
}

function ruleKey(issue: ScanIssue): string {
  return issue.axeRuleId ?? issue.customRuleId ?? `${issue.source}:${issue.wcagCriterion}`;
}

/**
 * Criterion-status roll-up (v1 methodology). Kept for compare/debug; not the
 * primary stored score as of SCORE_VERSION 3.
 */
export function criterionRollupScore(report: ScanReport): number {
  const relevant = report.criterionResults.filter((c) => c.criterionId !== "4.1.1");
  if (!relevant.length) return 0;
  const weights: Record<string, number> = {
    pass: 1,
    not_applicable: 1,
    warning: 0.6,
    needs_review: 0.4,
    fail: 0,
  };
  const total = relevant.reduce((sum, c) => sum + (weights[c.status] ?? 0), 0);
  return Math.round((total / relevant.length) * 100);
}

export interface FindingsHealthBreakdown {
  score: number;
  scoreVersion: number;
  ruleFamilyCount: number;
  uniqueHighSeverityRules: number;
  hasCritical: boolean;
  hasSerious: boolean;
  /** Ceiling applied because critical/serious findings were present (null when none). */
  severityCeilingApplied: number | null;
  /** True when ≥2 distinct critical/serious rule families, or a critical capped the score. */
  highSeverityDensity: boolean;
  /** Short honesty line for sales UI (not a conformance claim). */
  honestyNote: string;
}

function groupScoreableFindings(issues: ScanIssue[]): Map<string, { count: number; worst: ImpactKey }> {
  const groups = new Map<string, { count: number; worst: ImpactKey }>();
  const order: Record<ImpactKey, number> = { critical: 0, serious: 1, moderate: 2, minor: 3 };

  for (const issue of issues) {
    const key = ruleKey(issue);
    const impact = impactOf(issue);
    const prev = groups.get(key);
    if (!prev) {
      groups.set(key, { count: 1, worst: impact });
      continue;
    }
    prev.count += 1;
    if (order[impact] < order[prev.worst]) prev.worst = impact;
  }
  return groups;
}

function penaltyForGroups(groups: Map<string, { count: number; worst: ImpactKey }>): {
  penalty: number;
  uniqueHighSeverityRules: number;
  hasCritical: boolean;
  hasSerious: boolean;
} {
  let penalty = 0;
  let uniqueHighSeverityRules = 0;
  let hasCritical = false;
  let hasSerious = false;

  for (const g of groups.values()) {
    if (g.worst === "critical") {
      hasCritical = true;
      uniqueHighSeverityRules += 1;
    } else if (g.worst === "serious") {
      hasSerious = true;
      uniqueHighSeverityRules += 1;
    }
    const base = IMPACT_PENALTY[g.worst] ?? IMPACT_PENALTY.moderate;
    // First hit full weight; additional hits (same template rule) at REPEAT_FACTOR.
    // Cap each rule family so large crawls (dozens of the same contrast selector
    // pattern) cannot alone floor the health score.
    const raw = base + Math.max(0, g.count - 1) * base * REPEAT_FACTOR;
    penalty += Math.min(raw, base * RULE_CAP_MULTIPLIER);
  }

  if (uniqueHighSeverityRules > 1) {
    penalty += (uniqueHighSeverityRules - 1) * HIGH_SEVERITY_DENSITY_SURCHARGE;
  }

  return { penalty, uniqueHighSeverityRules, hasCritical, hasSerious };
}

function honestyNoteFor(opts: {
  hasCritical: boolean;
  hasSerious: boolean;
  highSeverityDensity: boolean;
  ruleFamilyCount: number;
}): string {
  if (opts.hasCritical) {
    return (
      "Critical automated findings cap this health number — a mid/high score is not possible while they remain. " +
      "This is automated A/AA signal only; many WCAG failures need human/AT review and will not appear here."
    );
  }
  if (opts.highSeverityDensity) {
    return (
      "Several distinct serious automated rule families were found; density surcharge applied. " +
      "Not a WCAG conformance result — untested criteria can still fail a human audit."
    );
  }
  if (opts.hasSerious) {
    return (
      "Serious automated findings lower the ceiling on this health number. " +
      "Passes never inflate the score; untested manual criteria are not counted as passes."
    );
  }
  if (opts.ruleFamilyCount === 0) {
    return (
      "No A/AA automated fail/warning rows on this sample. Clean automated runs score high but never 100 — " +
      "automation cannot prove conformance."
    );
  }
  return (
    "Findings-based automated health from observed A/AA axe/custom rows only. " +
    "Not a WCAG conformance certificate; famous demo failures and many real barriers need human judgment."
  );
}

/**
 * Full SCORE_VERSION 5 breakdown (score + sales honesty signals).
 */
export function findingsHealthBreakdown(report: ScanReport): FindingsHealthBreakdown {
  const issues = scoreableIssues(report).filter((i) => i.status === "fail" || i.status === "warning");
  if (!issues.length) {
    return {
      score: CLEAN_AUTOMATED_SCORE,
      scoreVersion: SCORE_VERSION,
      ruleFamilyCount: 0,
      uniqueHighSeverityRules: 0,
      hasCritical: false,
      hasSerious: false,
      severityCeilingApplied: null,
      highSeverityDensity: false,
      honestyNote: honestyNoteFor({
        hasCritical: false,
        hasSerious: false,
        highSeverityDensity: false,
        ruleFamilyCount: 0,
      }),
    };
  }

  const groups = groupScoreableFindings(issues);
  const { penalty, uniqueHighSeverityRules, hasCritical, hasSerious } = penaltyForGroups(groups);
  const severityCeilingApplied = hasCritical
    ? SEVERITY_CEILING.critical
    : hasSerious
      ? SEVERITY_CEILING.serious
      : null;
  const ceiling = severityCeilingApplied ?? SEVERITY_CEILING.none;
  const rawScore = 100 - penalty;
  const score = Math.round(Math.min(ceiling, Math.max(SCORE_FLOOR, rawScore)));
  const highSeverityDensity =
    uniqueHighSeverityRules >= 2 || (hasCritical && rawScore > SEVERITY_CEILING.critical);

  return {
    score,
    scoreVersion: SCORE_VERSION,
    ruleFamilyCount: groups.size,
    uniqueHighSeverityRules,
    hasCritical,
    hasSerious,
    severityCeilingApplied,
    highSeverityDensity,
    honestyNote: honestyNoteFor({
      hasCritical,
      hasSerious,
      highSeverityDensity,
      ruleFamilyCount: groups.size,
    }),
  };
}

/**
 * Automated health from observed A/AA findings (SCORE_VERSION 5).
 * Template-level repeats of the same rule get diminishing penalties.
 * Critical/serious presence applies a score ceiling so sparse critical hits
 * cannot look “healthy.” Clean automated runs score high but never 100.
 */
export function findingsHealthScore(report: ScanReport): number {
  return findingsHealthBreakdown(report).score;
}

/** Primary stored / sales health score for the current SCORE_VERSION. */
export function complianceScore(report: ScanReport): number {
  return findingsHealthScore(report);
}

/** True when an issue is AAA-only automated signal (shown in brief, not in primary score). */
export function isAaaOnlyFinding(issue: Pick<ScanIssue, "level">): boolean {
  return (issue.level || "").toUpperCase() === "AAA";
}
