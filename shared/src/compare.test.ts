import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { compareScanReports, detectMethodologyDrift } from "./compare.js";
import { issueFingerprint } from "./fingerprint.js";
import type { ScanIssue, ScanReport } from "./types.js";

function issue(partial: Partial<ScanIssue> & Pick<ScanIssue, "id" | "pageUrl" | "wcagCriterion">): ScanIssue {
  return {
    status: "fail",
    source: "axe",
    level: "A",
    impact: "serious",
    reproductionSteps: [],
    expectedBehavior: "",
    actualBehavior: "",
    recommendedFix: "",
    autoFixAvailable: false,
    humanReviewRequired: false,
    axeRuleId: "image-alt",
    ...partial,
  };
}

function report(issues: ScanIssue[], targetUrl = "https://example.com"): ScanReport {
  return {
    scanId: "s1",
    startedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    targetUrl,
    defaultConformanceTarget: "AA",
    viewports: [],
    issues,
    criterionResults: [],
    consoleErrors: [],
    networkSummary: [],
    disclaimer: "test",
  };
}

describe("issueFingerprint", () => {
  it("ignores viewport and normalizes trailing slash", () => {
    const a = issueFingerprint(
      issue({ id: "1", pageUrl: "https://ex.com/a/", wcagCriterion: "1.1.1", viewport: "desktop" })
    );
    const b = issueFingerprint(
      issue({ id: "2", pageUrl: "https://ex.com/a", wcagCriterion: "1.1.1", viewport: "mobile" })
    );
    assert.equal(a, b);
  });
});

describe("compareScanReports", () => {
  it("detects new, resolved, persistent, and severity changes", () => {
    const shared = issue({
      id: "p",
      pageUrl: "https://ex.com/",
      wcagCriterion: "1.1.1",
      selector: "#logo",
    });
    const gone = issue({
      id: "g",
      pageUrl: "https://ex.com/old",
      wcagCriterion: "1.3.1",
      axeRuleId: "label",
      selector: "input",
    });
    const baseline = report([shared, gone]);
    const current = report([
      { ...shared, impact: "critical" },
      issue({
        id: "n",
        pageUrl: "https://ex.com/new",
        wcagCriterion: "2.4.4",
        axeRuleId: "link-name",
        selector: "a",
        impact: "moderate",
      }),
    ]);

    const result = compareScanReports(baseline, current);
    assert.equal(result.newFindings.length, 1);
    assert.equal(result.resolvedFindings.length, 1);
    assert.equal(result.severityChanges.length, 1);
    assert.ok(result.persistentFindings.length >= 1);
    assert.equal(typeof result.scoreDelta, "number");
    assert.match(result.disclaimer, /not a legal conformance/i);
  });

  it("flags methodology drift separately from regressions", () => {
    const drift = detectMethodologyDrift(
      { maxPages: 10, scoreVersion: 1 },
      { maxPages: 80, scoreVersion: 1 }
    );
    assert.equal(drift.flagged, true);
    assert.ok(drift.reasons.some((r) => r.includes("maxPages")));

    const base = report([]);
    const cur = report([
      issue({ id: "x", pageUrl: "https://ex.com/", wcagCriterion: "1.1.1" }),
    ]);
    const compared = compareScanReports(base, cur, {
      baseline: { maxPages: 10 },
      current: { maxPages: 80 },
    });
    assert.equal(compared.methodologyDrift.flagged, true);
    assert.match(compared.disclaimer, /drift/i);
  });
});
