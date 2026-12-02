import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isCmpHelperIframeHtml,
  isConsentBannerFinding,
} from "./consent-banner.js";
import { actionableIssues, findingsHealthScore, SCORE_VERSION } from "./scoring.js";
import { buildSalesScanBrief } from "./sales-brief.js";
import type { ScanIssue, ScanReport } from "./types.js";

function issue(partial: Partial<ScanIssue> & Pick<ScanIssue, "id" | "wcagCriterion">): ScanIssue {
  return {
    status: "fail",
    source: "axe",
    pageUrl: "https://example.com/",
    level: "AA",
    impact: "serious",
    reproductionSteps: [],
    expectedBehavior: "",
    actualBehavior: "",
    recommendedFix: "",
    autoFixAvailable: false,
    humanReviewRequired: true,
    ...partial,
  };
}

function report(issues: ScanIssue[]): ScanReport {
  return {
    scanId: "t",
    startedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    targetUrl: "https://example.com/",
    defaultConformanceTarget: "AA",
    viewports: [],
    issues,
    criterionResults: [],
    consoleErrors: [],
    networkSummary: [],
    disclaimer: "test",
  };
}

describe("consent banner heuristics", () => {
  it("flags known CMP selectors and Cookiebot markup", () => {
    assert.equal(
      isConsentBannerFinding({
        selector: "#CybotCookiebotDialogBodyButtonAccept",
        elementHtmlSnippet: "<button id=\"CybotCookiebotDialogBodyButtonAccept\">Allow all</button>",
      }),
      true
    );
    assert.equal(
      isConsentBannerFinding({
        selector: "#onetrust-banner-sdk .ot-sdk-container",
        elementHtmlSnippet: "<div id=\"onetrust-banner-sdk\">We use cookies</div>",
      }),
      true
    );
    assert.equal(
      isConsentBannerFinding({
        selector: "#ucpf-banner button",
        elementHtmlSnippet: '<div id="ucpf-banner" class="ucpf-banner">YOUR PRIVACY CHOICES</div>',
      }),
      true
    );
  });

  it("flags 1×1 hidden helper iframes", () => {
    const html =
      '<iframe height="1" width="1" style="position: absolute; top: 0px; left: 0px; visibility: hidden;"></iframe>';
    assert.equal(isCmpHelperIframeHtml(html), true);
    assert.equal(isConsentBannerFinding({ selector: "iframe", elementHtmlSnippet: html }), true);
  });

  it("does not flag ordinary page content that merely mentions cookies in copy", () => {
    assert.equal(
      isConsentBannerFinding({
        selector: "main p.hero",
        elementHtmlSnippet: "<p class=\"hero\">Our cookie recipes are famous.</p>",
        actualBehavior: "Contrast issue on hero copy",
      }),
      false
    );
    assert.equal(
      isConsentBannerFinding({
        selector: ".bg-white .text-ink\\/60",
        elementHtmlSnippet: "<p class=\"text-[11px] text-ink/60\">$50 certificate</p>",
        axeRuleId: "color-contrast",
      }),
      false
    );
  });

  it("flags first-party privacy/cookie choice dialogs (e.g. poconoshalfoff)", () => {
    assert.equal(
      isConsentBannerFinding({
        selector: "[role=dialog]",
        elementHtmlSnippet:
          '<div role="dialog" aria-modal="true"><p>Privacy and cookies, GDPR</p><h2>Your privacy choices</h2><button>Accept all</button><button>Reject all</button></div>',
      }),
      true
    );
    assert.equal(
      isConsentBannerFinding({
        selector: "button.primary-cta",
        elementHtmlSnippet: "<button class=\"primary-cta\">Accept all offers</button>",
        actualBehavior: "Button name is unclear for assistive tech",
      }),
      false
    );
    assert.equal(
      isConsentBannerFinding({
        selector: "button",
        elementHtmlSnippet: "<button type=\"button\">Accept all</button>",
        actualBehavior: "Low contrast on Accept all in cookie consent banner",
      }),
      true
    );
  });
});

describe("scoring excludes consent banners", () => {
  it("bumps SCORE_VERSION for the methodology change", () => {
    assert.equal(SCORE_VERSION, 5);
  });

  it("drops CMP helper iframe from actionableIssues and score penalties", () => {
    const iframe = issue({
      id: "iframe",
      wcagCriterion: "4.1.2",
      status: "warning",
      source: "custom",
      impact: "moderate",
      customRuleId: "custom-iframe-title",
      selector: "iframe",
      elementHtmlSnippet:
        '<iframe height="1" width="1" style="position: absolute; top: 0px; left: 0px; visibility: hidden;"></iframe>',
      actualBehavior: "`<iframe>` missing non-empty `title`.",
    });
    const contrast = issue({
      id: "contrast",
      wcagCriterion: "1.4.3",
      axeRuleId: "color-contrast",
      selector: ".price",
      elementHtmlSnippet: "<p class=\"price\">$50 certificate</p>",
    });

    const r = report([iframe, contrast]);
    const actionable = actionableIssues(r);
    assert.equal(actionable.length, 1);
    assert.equal(actionable[0]!.id, "contrast");

    const withBanner = findingsHealthScore(r);
    const withoutOnly = findingsHealthScore(report([contrast]));
    assert.equal(withBanner, withoutOnly);

    const brief = buildSalesScanBrief(r);
    assert.equal(brief.occurrenceCount, 1);
    assert.ok((brief.consentBannerFindingsExcluded ?? 0) >= 1);
    assert.ok(!brief.topBarriers.some((b) => b.axeRuleId === undefined && b.wcagCriterion === "4.1.2"));
  });

  it("still counts real page 4.1.2 findings", () => {
    const real = issue({
      id: "aria",
      wcagCriterion: "4.1.2",
      axeRuleId: "aria-prohibited-attr",
      selector: ".leading-\\[1\\.1\\]",
      elementHtmlSnippet:
        '<p data-statement="true" class="font-display" aria-label="You were going to eat dinner anyway.">',
      actualBehavior: "Elements must only use permitted ARIA attributes",
    });
    const r = report([real]);
    assert.equal(actionableIssues(r).length, 1);
    const brief = buildSalesScanBrief(r);
    assert.equal(brief.topBarriers.some((b) => b.wcagCriterion === "4.1.2"), true);
  });

  it("keeps real contrast findings and drops CMP-only 4.1.2 from the sales brief", () => {
    const cmp = issue({
      id: "cmp-aria",
      wcagCriterion: "4.1.2",
      axeRuleId: "aria-dialog-name",
      selector: "[role=dialog]",
      elementHtmlSnippet:
        '<div role="dialog"><p>Privacy and cookies, GDPR</p><h2>Your privacy choices</h2></div>',
      impact: "serious",
      screenshotBase64: "bbbb".repeat(20),
    });
    const contrast = issue({
      id: "contrast",
      wcagCriterion: "1.4.3",
      axeRuleId: "color-contrast",
      selector: ".text-ink\\/60",
      elementHtmlSnippet: '<p class="text-[11px] text-ink/60">$50 certificate</p>',
      screenshotBase64: "cccc".repeat(20),
    });
    const brief = buildSalesScanBrief(report([cmp, contrast]));
    assert.equal(brief.topBarriers.some((b) => b.wcagCriterion === "4.1.2"), false);
    assert.equal(brief.topBarriers.some((b) => b.wcagCriterion === "1.4.3"), true);
    assert.equal(brief.screenshots.every((s) => s.wcagCriterion !== "4.1.2"), true);
    assert.ok((brief.consentBannerFindingsExcluded ?? 0) >= 1);
    const score = findingsHealthScore(report([cmp, contrast]));
    const scoreContrastOnly = findingsHealthScore(report([contrast]));
    assert.equal(score, scoreContrastOnly);
  });
});
