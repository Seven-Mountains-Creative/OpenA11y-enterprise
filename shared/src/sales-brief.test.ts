import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSalesScanBrief } from "./sales-brief.js";
import type { ScanReport } from "./types.js";

function sampleReport(withShot = true): ScanReport {
  return {
    scanId: "s1",
    startedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    targetUrl: "https://example.com/",
    defaultConformanceTarget: "AA",
    viewports: [],
    issues: [
      {
        id: "i1",
        status: "fail",
        source: "axe",
        pageUrl: "https://example.com/",
        wcagCriterion: "1.4.3",
        level: "AA",
        impact: "serious",
        selector: "p.bad",
        axeRuleId: "color-contrast",
        screenshotBase64: withShot ? "aaaa".repeat(20) : undefined,
        reproductionSteps: ["Open page"],
        expectedBehavior: "Contrast meets AA",
        actualBehavior: "Low contrast text",
        recommendedFix: "Darken text",
        autoFixAvailable: false,
        humanReviewRequired: true,
      },
      {
        id: "i2",
        status: "fail",
        source: "axe",
        pageUrl: "https://example.com/about",
        wcagCriterion: "1.4.3",
        level: "AA",
        impact: "serious",
        selector: "a.link",
        axeRuleId: "color-contrast",
        reproductionSteps: ["Open about"],
        expectedBehavior: "Contrast meets AA",
        actualBehavior: "Low contrast link",
        recommendedFix: "Darken link",
        autoFixAvailable: false,
        humanReviewRequired: true,
      },
      {
        id: "i3",
        status: "fail",
        source: "axe",
        pageUrl: "https://example.com/",
        wcagCriterion: "2.4.7",
        level: "AA",
        impact: "critical",
        selector: "button",
        axeRuleId: "focus-order",
        reproductionSteps: ["Tab"],
        expectedBehavior: "Visible focus",
        actualBehavior: "No focus ring",
        recommendedFix: "Add outline",
        autoFixAvailable: false,
        humanReviewRequired: true,
      },
    ],
    criterionResults: [],
    consoleErrors: [],
    networkSummary: [],
    disclaimer: "test",
    crawlSummary: {
      seedUrl: "https://example.com/",
      sitemapUrlsFound: 3,
      urlsQueuedForAudit: 3,
      pagesScanned: 2,
      sitemapDocumentsFetched: 1,
      reachedPage: true,
    },
  };
}

describe("buildSalesScanBrief", () => {
  it("summarizes severity, uniqueness, barriers, and screenshots", () => {
    const brief = buildSalesScanBrief(sampleReport(true), { storedScore: 42 });
    assert.equal(brief.score, 42);
    assert.equal(brief.occurrenceCount, 3);
    assert.equal(brief.uniqueFindingCount, 3);
    assert.ok(brief.severity.serious >= 2);
    assert.ok(brief.severity.critical >= 1);
    assert.ok(brief.topBarriers.length >= 1);
    assert.equal(brief.topBarriers[0]?.impact, "critical");
    assert.equal(brief.screenshots.length, 1);
    assert.match(brief.scoreDisclaimer, /not a WCAG conformance/i);
    assert.match(brief.scoreDisclaimer, /SCORE_VERSION 5/);
    assert.ok(typeof brief.scoreHonestyNote === "string" && brief.scoreHonestyNote.length > 20);
    assert.match(brief.coverageNote, /Checked 2 page/i);
    assert.ok(brief.recommendations.length >= 1);
  });

  it("dedupes talking points by WCAG criterion", () => {
    const report = sampleReport(false);
    report.issues.push({
      id: "i4",
      status: "fail",
      source: "custom",
      pageUrl: "https://example.com/",
      wcagCriterion: "1.4.3",
      level: "AA",
      impact: "moderate",
      selector: "span.other",
      customRuleId: "custom-other-contrast",
      reproductionSteps: [],
      expectedBehavior: "",
      actualBehavior: "",
      recommendedFix: "",
      autoFixAvailable: false,
      humanReviewRequired: true,
    });
    const brief = buildSalesScanBrief(report);
    const contrast = brief.topBarriers.filter((b) => b.wcagCriterion === "1.4.3");
    assert.equal(contrast.length, 1);
    assert.equal(contrast[0]?.occurrenceCount, 3);
    assert.equal(contrast[0]?.impact, "serious");
  });

  it("handles reports without screenshots honestly", () => {
    const brief = buildSalesScanBrief(sampleReport(false));
    assert.equal(brief.screenshots.length, 0);
    assert.equal(brief.screenshotCaptureEnabled, false);
  });
});
