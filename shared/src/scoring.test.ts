import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SCORE_VERSION,
  complianceScore,
  criterionRollupScore,
  findingsHealthBreakdown,
  findingsHealthScore,
} from "./scoring.js";
import type { ScanReport } from "./types.js";

function baseReport(issues: ScanReport["issues"], criterionResults: ScanReport["criterionResults"]): ScanReport {
  return {
    scanId: "t",
    startedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    targetUrl: "https://example.com/",
    defaultConformanceTarget: "AA",
    viewports: [],
    issues,
    criterionResults,
    consoleErrors: [],
    networkSummary: [],
    disclaimer: "test",
  };
}

function issue(partial: Partial<ScanReport["issues"][number]> & Pick<ScanReport["issues"][number], "id">): ScanReport["issues"][number] {
  return {
    status: "fail",
    source: "axe",
    pageUrl: "https://example.com/",
    wcagCriterion: "1.4.3",
    level: "AA",
    impact: "serious",
    selector: "p",
    axeRuleId: "color-contrast",
    reproductionSteps: [],
    expectedBehavior: "",
    actualBehavior: "",
    recommendedFix: "",
    autoFixAvailable: false,
    humanReviewRequired: true,
    ...partial,
  };
}

describe("scoring v5", () => {
  it("exposes SCORE_VERSION 5", () => {
    assert.equal(SCORE_VERSION, 5);
  });

  it("scores clean automated runs high but not 100", () => {
    const report = baseReport([], [
      {
        criterionId: "1.1.1",
        automationLevel: "assisted",
        status: "needs_review",
        evaluationKind: "manual_review_required",
        evaluationReason: "Assisted criterion — AT verification required.",
        issues: [],
      },
      {
        criterionId: "1.4.3",
        automationLevel: "automatic",
        status: "pass",
        evaluationKind: "automated_pass",
        evaluationReason: "No automated contrast fails on sampled pages.",
        issues: [],
      },
    ]);
    assert.equal(findingsHealthScore(report), 94);
    assert.equal(complianceScore(report), 94);
    // Old roll-up would still look mid-range because of needs_review.
    assert.ok(criterionRollupScore(report) < 80);
  });

  it("does not let AAA-only contrast-enhanced rows crush findingsHealthScore", () => {
    const aa = issue({ id: "aa" });
    const aaaMany = Array.from({ length: 40 }, (_, i) =>
      issue({
        id: `aaa${i}`,
        wcagCriterion: "1.4.6",
        level: "AAA",
        axeRuleId: "color-contrast-enhanced",
        selector: `.t${i}`,
      })
    );
    const withAaa = findingsHealthScore(baseReport([aa, ...aaaMany], []));
    const aaOnly = findingsHealthScore(baseReport([aa], []));
    assert.equal(withAaa, aaOnly);
    assert.ok(withAaa <= 80);
    assert.ok(withAaa >= 60);
  });

  it("does not let CMP cookie-banner rows crush findingsHealthScore", () => {
    const cmp = issue({
      id: "cmp",
      wcagCriterion: "4.1.2",
      impact: "serious",
      selector: "#CybotCookiebotDialog",
      elementHtmlSnippet: '<div id="CybotCookiebotDialog">Allow all cookies</div>',
      axeRuleId: "aria-dialog-name",
    });
    const pageIssue = issue({ id: "page" });
    assert.equal(
      findingsHealthScore(baseReport([cmp, pageIssue], [])),
      findingsHealthScore(baseReport([pageIssue], []))
    );
  });

  it("applies diminishing penalties for repeated template contrast hits", () => {
    const contrast = (n: number) =>
      Array.from({ length: n }, (_, i) =>
        issue({
          id: `c${i}`,
          selector: `.x${i}`,
        })
      );

    const one = findingsHealthScore(baseReport(contrast(1), []));
    const four = findingsHealthScore(baseReport(contrast(4), []));
    const thirty = findingsHealthScore(baseReport(contrast(30), []));
    assert.ok(one > four);
    // Four template hits should not look like four independent disasters.
    assert.ok(four >= 65);
    assert.ok(one - four < 20);
    // Large crawls must not floor solely from one repeated contrast rule.
    assert.ok(thirty >= 60);
    assert.ok(four - thirty < 16);
  });

  it("caps score when critical findings are present (WAI bad-demo shape)", () => {
    // Reproduces https://www.w3.org/WAI/demos/bad/before/home.html automated signal:
    // axe meta-refresh (critical) + custom-meta-refresh (moderate) → was 82 under v4.
    const report = baseReport(
      [
        issue({
          id: "axe-refresh",
          wcagCriterion: "2.2.1",
          level: "A",
          impact: "critical",
          axeRuleId: "meta-refresh",
          customRuleId: undefined,
        }),
        issue({
          id: "custom-refresh",
          status: "warning",
          source: "custom",
          wcagCriterion: "2.2.2",
          level: "A",
          impact: "moderate",
          axeRuleId: undefined,
          customRuleId: "custom-meta-refresh",
        }),
      ],
      []
    );
    const breakdown = findingsHealthBreakdown(report);
    assert.equal(breakdown.hasCritical, true);
    assert.equal(breakdown.severityCeilingApplied, 58);
    assert.ok(breakdown.score <= 58);
    assert.ok(breakdown.score < 70);
    assert.ok(breakdown.highSeverityDensity);
    assert.match(breakdown.honestyNote, /Critical/i);
  });

  it("applies density surcharge across distinct serious rule families", () => {
    const multi = baseReport(
      [
        issue({ id: "c1", axeRuleId: "color-contrast" }),
        issue({ id: "l1", wcagCriterion: "2.4.4", axeRuleId: "link-name", impact: "serious" }),
        issue({ id: "b1", wcagCriterion: "4.1.2", axeRuleId: "button-name", impact: "serious" }),
      ],
      []
    );
    const single = findingsHealthScore(baseReport([issue({ id: "c1" })], []));
    const many = findingsHealthScore(multi);
    assert.ok(many < single);
    assert.ok(many <= 70);
    const breakdown = findingsHealthBreakdown(multi);
    assert.equal(breakdown.uniqueHighSeverityRules, 3);
    assert.equal(breakdown.highSeverityDensity, true);
  });

  it("does not let passed checks inflate the score above clean baseline", () => {
    // Score is findings-only — criterionResults passes are irrelevant.
    const withPasses = baseReport([], [
      {
        criterionId: "1.4.3",
        automationLevel: "automatic",
        status: "pass",
        evaluationKind: "automated_pass",
        evaluationReason: "ok",
        issues: [],
      },
      {
        criterionId: "2.4.2",
        automationLevel: "automatic",
        status: "pass",
        evaluationKind: "automated_pass",
        evaluationReason: "ok",
        issues: [],
      },
    ]);
    assert.equal(findingsHealthScore(withPasses), 94);
    assert.ok(criterionRollupScore(withPasses) === 100);
  });
});
