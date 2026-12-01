import type { ScanIssue, ScanReport } from "./types.js";

/** Rows from axe/custom heuristics — excludes governance checklist templates. */
export function actionableIssues(report: ScanReport): ScanIssue[] {
  return report.issues.filter((i) => i.source !== "manual_template");
}

/**
 * Heuristic accessibility health score (0–100).
 * Versioned for historical configs — bump SCORE_VERSION when weights change.
 */
export const SCORE_VERSION = 1;

export function complianceScore(report: ScanReport): number {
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
