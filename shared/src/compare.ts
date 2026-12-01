import { issueFingerprint, normalizePageUrl } from "./fingerprint.js";
import { complianceScore } from "./scoring.js";
import type { ScanIssue, ScanReport } from "./types.js";

export type CompareChangeKind =
  | "new"
  | "resolved"
  | "persistent"
  | "severity_changed";

export interface ComparedFinding {
  fingerprint: string;
  kind: CompareChangeKind;
  baselineImpact?: ScanIssue["impact"];
  currentImpact?: ScanIssue["impact"];
  pageUrl?: string;
  wcagCriterion?: string;
  ruleId?: string;
  selector?: string;
}

export interface MethodologyDrift {
  flagged: boolean;
  reasons: string[];
}

export interface ScanCompareResult {
  newFindings: ComparedFinding[];
  resolvedFindings: ComparedFinding[];
  persistentFindings: ComparedFinding[];
  severityChanges: ComparedFinding[];
  scoreDelta: number | null;
  baselineScore: number | null;
  currentScore: number | null;
  pagesAdded: string[];
  pagesRemoved: string[];
  methodologyDrift: MethodologyDrift;
  disclaimer: string;
}

export interface ScanScopeMeta {
  maxPages?: number;
  crawlSite?: boolean;
  followInPageLinks?: boolean;
  standard?: string;
  scoreVersion?: number;
  preset?: string;
  source?: string;
}

const IMPACT_RANK: Record<ScanIssue["impact"], number> = {
  minor: 0,
  moderate: 1,
  serious: 2,
  critical: 3,
};

function indexIssues(issues: ScanIssue[]): Map<string, ScanIssue> {
  const map = new Map<string, ScanIssue>();
  for (const issue of issues) {
    const fp = issueFingerprint(issue);
    const prev = map.get(fp);
    if (!prev || IMPACT_RANK[issue.impact] > IMPACT_RANK[prev.impact]) {
      map.set(fp, issue);
    }
  }
  return map;
}

function pagesFromReport(report: ScanReport): Set<string> {
  const pages = new Set<string>();
  pages.add(normalizePageUrl(report.targetUrl));
  for (const issue of report.issues) {
    pages.add(normalizePageUrl(issue.pageUrl));
  }
  return pages;
}

export function detectMethodologyDrift(
  baseline: ScanScopeMeta | null | undefined,
  current: ScanScopeMeta | null | undefined
): MethodologyDrift {
  const reasons: string[] = [];
  if (!baseline || !current) {
    return {
      flagged: false,
      reasons: baseline || current ? ["One side missing scope metadata — treat score deltas cautiously."] : [],
    };
  }
  const checks: (keyof ScanScopeMeta)[] = [
    "maxPages",
    "crawlSite",
    "followInPageLinks",
    "standard",
    "scoreVersion",
    "preset",
  ];
  for (const key of checks) {
    if (baseline[key] !== undefined && current[key] !== undefined && baseline[key] !== current[key]) {
      reasons.push(`Scope/ruleset field "${key}" changed (${String(baseline[key])} → ${String(current[key])})`);
    }
  }
  return {
    flagged: reasons.length > 0,
    reasons,
  };
}

/**
 * Compare two ScanReports for monitoring. Score/coverage deltas with methodology
 * drift are informational — not silent “regressions.”
 */
export function compareScanReports(
  baseline: ScanReport,
  current: ScanReport,
  scopes?: { baseline?: ScanScopeMeta | null; current?: ScanScopeMeta | null }
): ScanCompareResult {
  const baseMap = indexIssues(baseline.issues);
  const curMap = indexIssues(current.issues);

  const newFindings: ComparedFinding[] = [];
  const resolvedFindings: ComparedFinding[] = [];
  const persistentFindings: ComparedFinding[] = [];
  const severityChanges: ComparedFinding[] = [];

  for (const [fp, cur] of curMap) {
    const base = baseMap.get(fp);
    const row = {
      fingerprint: fp,
      pageUrl: cur.pageUrl,
      wcagCriterion: cur.wcagCriterion,
      ruleId: cur.axeRuleId ?? cur.customRuleId ?? cur.source,
      selector: cur.selector,
      currentImpact: cur.impact,
      baselineImpact: base?.impact,
    };
    if (!base) {
      newFindings.push({ ...row, kind: "new" });
    } else if (base.impact !== cur.impact) {
      severityChanges.push({ ...row, kind: "severity_changed" });
      persistentFindings.push({ ...row, kind: "persistent" });
    } else {
      persistentFindings.push({ ...row, kind: "persistent" });
    }
  }

  for (const [fp, base] of baseMap) {
    if (!curMap.has(fp)) {
      resolvedFindings.push({
        fingerprint: fp,
        kind: "resolved",
        pageUrl: base.pageUrl,
        wcagCriterion: base.wcagCriterion,
        ruleId: base.axeRuleId ?? base.customRuleId ?? base.source,
        selector: base.selector,
        baselineImpact: base.impact,
      });
    }
  }

  const basePages = pagesFromReport(baseline);
  const curPages = pagesFromReport(current);
  const pagesAdded = [...curPages].filter((p) => !basePages.has(p));
  const pagesRemoved = [...basePages].filter((p) => !curPages.has(p));

  const baselineScore = complianceScore(baseline);
  const currentScore = complianceScore(current);
  const methodologyDrift = detectMethodologyDrift(scopes?.baseline, scopes?.current);

  return {
    newFindings,
    resolvedFindings,
    persistentFindings,
    severityChanges,
    scoreDelta: currentScore - baselineScore,
    baselineScore,
    currentScore,
    pagesAdded,
    pagesRemoved,
    methodologyDrift,
    disclaimer:
      "Comparison is heuristic evidence for developers — not a legal conformance claim. " +
      (methodologyDrift.flagged
        ? "Methodology/scope drift detected: score or finding deltas must not be treated as silent regressions."
        : "Comparable scope assumed; re-check if crawl budget or ruleset changed."),
  };
}

export function scopeMetaFromConfig(
  config: Record<string, unknown> | null | undefined,
  scoreVersion?: number
): ScanScopeMeta {
  const c = config ?? {};
  return {
    maxPages: typeof c.maxPages === "number" ? c.maxPages : undefined,
    crawlSite: typeof c.crawlSite === "boolean" ? c.crawlSite : undefined,
    followInPageLinks: typeof c.followInPageLinks === "boolean" ? c.followInPageLinks : undefined,
    standard: typeof c.standard === "string" ? c.standard : undefined,
    preset: typeof c.preset === "string" ? c.preset : undefined,
    source: typeof c.source === "string" ? c.source : undefined,
    scoreVersion,
  };
}
