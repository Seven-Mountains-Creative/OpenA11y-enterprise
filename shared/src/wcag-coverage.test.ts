import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WCAG22_RULES } from "./wcag-registry.js";
import {
  buildInitialCriterionResults,
  buildWcagCoverageMatrix,
  mergeCriterionCoverage,
  summarizeAutomationPosture,
} from "./wcag-coverage.js";
import type { ScanIssue, ScanReport } from "./types.js";

describe("wcag coverage matrix", () => {
  it("initializes every non-removed SC with evaluationKind", () => {
    const rows = buildInitialCriterionResults();
    const expected = WCAG22_RULES.filter((r) => r.level !== "removed").length;
    assert.equal(rows.length, expected);
    assert.ok(rows.every((r) => r.evaluationKind && r.evaluationReason));
    assert.ok(!rows.some((r) => r.criterionId === "4.1.1"));
  });

  it("never drops SCs when merging issues", () => {
    const base = buildInitialCriterionResults();
    const issue: ScanIssue = {
      id: "x",
      status: "fail",
      source: "axe",
      pageUrl: "https://example.com/",
      wcagCriterion: "1.4.3",
      level: "AA",
      impact: "serious",
      axeRuleId: "color-contrast",
      reproductionSteps: [],
      expectedBehavior: "",
      actualBehavior: "",
      recommendedFix: "",
      autoFixAvailable: false,
      humanReviewRequired: true,
    };
    const merged = mergeCriterionCoverage(base, [issue]);
    assert.equal(merged.length, base.length);
    const contrast = merged.find((r) => r.criterionId === "1.4.3");
    assert.equal(contrast?.evaluationKind, "confirmed_violation");
    const media = merged.find((r) => r.criterionId === "1.2.2");
    assert.ok(
      media?.evaluationKind === "manual_review_required" || media?.evaluationKind === "not_tested"
    );
  });

  it("summarizes posture and matrix percents", () => {
    const posture = summarizeAutomationPosture();
    assert.ok(posture.automatic > 0);
    assert.ok(posture.assisted > 0);
    assert.ok(posture.manual > 0);

    const report = {
      criterionResults: mergeCriterionCoverage(buildInitialCriterionResults(), []),
    } as ScanReport;
    const matrix = buildWcagCoverageMatrix(report);
    assert.equal(matrix.inScopeCriteria, report.criterionResults.length);
    assert.equal(
      Object.values(matrix.buckets).reduce((a, b) => a + b, 0),
      matrix.inScopeCriteria
    );
    assert.match(matrix.disclaimer, /not a conformance/i);
  });
});
