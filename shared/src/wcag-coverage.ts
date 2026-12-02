import { WCAG22_RULES, getRuleById } from "./wcag-registry.js";
import type {
  AutomationLevel,
  ConformanceStatus,
  CriterionEvaluationKind,
  CriterionScanResult,
  ScanReport,
  WcagCoverageBucketCounts,
  WcagCoverageMatrix,
  WcagLevel,
} from "./types.js";

const EMPTY_BUCKETS = (): WcagCoverageBucketCounts => ({
  confirmed_violation: 0,
  potential_issue: 0,
  manual_review_required: 0,
  automated_pass: 0,
  not_applicable: 0,
  not_tested: 0,
  unable_to_evaluate: 0,
});

export function evaluationKindToStatus(kind: CriterionEvaluationKind): ConformanceStatus {
  switch (kind) {
    case "confirmed_violation":
      return "fail";
    case "potential_issue":
      return "warning";
    case "automated_pass":
      return "pass";
    case "not_applicable":
      return "not_applicable";
    case "manual_review_required":
    case "not_tested":
    case "unable_to_evaluate":
    default:
      return "needs_review";
  }
}

export function defaultEvaluationForAutomation(
  automation: AutomationLevel,
  humanJudgmentRequired: boolean
): { kind: CriterionEvaluationKind; reason: string } {
  if (automation === "automatic" && !humanJudgmentRequired) {
    return {
      kind: "not_tested",
      reason: "Automatic rule available but no pass/fail signal was recorded for this sample.",
    };
  }
  if (automation === "automatic") {
    return {
      kind: "not_tested",
      reason: "Partial automation only — confirm edge cases with Understanding WCAG.",
    };
  }
  if (automation === "assisted") {
    return {
      kind: "not_tested",
      reason:
        "Assisted criterion: heuristics/axe may flag issues, but pass requires human/AT verification.",
    };
  }
  return {
    kind: "manual_review_required",
    reason:
      "Not reliably automatable (e.g. captions quality, reading level, visual judgment). Manual/AT evidence required — never treat silence as pass.",
  };
}

/** Build initial coverage rows for every non-removed registry SC. */
export function buildInitialCriterionResults(opts?: {
  scopeLevels?: Array<Exclude<WcagLevel, "removed">>;
}): CriterionScanResult[] {
  const levels = opts?.scopeLevels;
  return WCAG22_RULES.filter((r) => r.level !== "removed")
    .filter((r) => !levels || levels.includes(r.level as Exclude<WcagLevel, "removed">))
    .map((r) => {
      const def = defaultEvaluationForAutomation(r.automationLevel, r.humanJudgmentRequired);
      return {
        criterionId: r.id,
        automationLevel: r.automationLevel,
        status: evaluationKindToStatus(def.kind),
        evaluationKind: def.kind,
        evaluationReason: def.reason,
        issues: [],
        notes: r.humanJudgmentRequired
          ? "Human judgment required per registry."
          : "Confirm with Understanding WCAG 2.2.",
      };
    });
}

/**
 * Merge observed issues into the full SC matrix without dropping any criterion.
 */
export function mergeCriterionCoverage(
  base: CriterionScanResult[],
  issues: ScanReport["issues"]
): CriterionScanResult[] {
  const byId = new Map(
    base.map((c) => [
      c.criterionId,
      { ...c, issues: [] as ScanReport["issues"] },
    ])
  );

  for (const issue of issues) {
    if (issue.source === "manual_template") continue;
    const row = byId.get(issue.wcagCriterion);
    if (!row) continue;
    row.issues.push(issue);
  }

  for (const row of byId.values()) {
    const rule = getRuleById(row.criterionId);
    const hasFail = row.issues.some((i) => i.status === "fail");
    const hasWarn = row.issues.some((i) => i.status === "warning");
    const hasReview = row.issues.some((i) => i.status === "needs_review");

    if (hasFail) {
      row.status = "fail";
      row.evaluationKind = "confirmed_violation";
      row.evaluationReason = `Confirmed automated/heuristic violation (${row.issues.filter((i) => i.status === "fail").length} fail row(s)).`;
    } else if (hasWarn) {
      row.status = "warning";
      row.evaluationKind = "potential_issue";
      row.evaluationReason = `Potential issue flagged for assisted review (${row.issues.filter((i) => i.status === "warning").length} warning row(s)).`;
    } else if (hasReview) {
      row.status = "needs_review";
      row.evaluationKind = "manual_review_required";
      row.evaluationReason = "Scanner emitted an explicit manual-review finding for this criterion.";
    } else if (rule?.automationLevel === "automatic") {
      row.status = "pass";
      row.evaluationKind = "automated_pass";
      row.evaluationReason =
        "No automated fail/warning on sampled pages for this automatic rule set (narrow pass — not a conformance claim).";
    } else {
      const def = defaultEvaluationForAutomation(
        rule?.automationLevel ?? row.automationLevel,
        rule?.humanJudgmentRequired ?? true
      );
      row.evaluationKind = def.kind;
      row.evaluationReason = def.reason;
      row.status = evaluationKindToStatus(def.kind);
    }
  }

  return [...byId.values()];
}

export function buildWcagCoverageMatrix(report: ScanReport): WcagCoverageMatrix {
  const rows = report.criterionResults.filter((c) => c.criterionId !== "4.1.1");
  const buckets = EMPTY_BUCKETS();
  for (const row of rows) {
    const kind = row.evaluationKind ?? inferKindFromLegacyStatus(row);
    buckets[kind] += 1;
  }
  const inScope = rows.length;
  const automatedSignals =
    buckets.automated_pass + buckets.confirmed_violation + buckets.potential_issue;
  const manualOutstanding = buckets.manual_review_required + buckets.not_tested;
  return {
    totalCriteria: WCAG22_RULES.length,
    inScopeCriteria: inScope,
    buckets,
    automatedSignalPercent: inScope ? Math.round((automatedSignals / inScope) * 100) : 0,
    manualOutstandingPercent: inScope ? Math.round((manualOutstanding / inScope) * 100) : 0,
    disclaimer:
      "Coverage matrix lists every WCAG 2.2 success criterion in scope. Automated pass/violation covers only a subset; most SCs remain not tested or manual review required. This is not a conformance certificate.",
  };
}

function inferKindFromLegacyStatus(row: CriterionScanResult): CriterionEvaluationKind {
  if (row.evaluationKind) return row.evaluationKind;
  switch (row.status) {
    case "fail":
      return "confirmed_violation";
    case "warning":
      return "potential_issue";
    case "pass":
      return "automated_pass";
    case "not_applicable":
      return "not_applicable";
    default:
      return row.automationLevel === "manual" ? "manual_review_required" : "not_tested";
  }
}

export function summarizeAutomationPosture(): {
  automatic: number;
  assisted: number;
  manual: number;
  removed: number;
} {
  let automatic = 0;
  let assisted = 0;
  let manual = 0;
  let removed = 0;
  for (const r of WCAG22_RULES) {
    if (r.level === "removed") {
      removed += 1;
      continue;
    }
    if (r.automationLevel === "automatic") automatic += 1;
    else if (r.automationLevel === "assisted") assisted += 1;
    else manual += 1;
  }
  return { automatic, assisted, manual, removed };
}
