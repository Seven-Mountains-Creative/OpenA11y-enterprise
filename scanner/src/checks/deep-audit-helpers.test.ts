import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  alertRoleMisuseHeuristic,
  analyzeKeyboardSmokeSamples,
  analyzePdfByteHeuristics,
  analyzeTargetSizeSpacing,
  contrastRatioRgb,
  countReadingOrderInversions,
  describePdfInventory,
  findCoverageGaps,
  ibmLevelToFinding,
  isCrossOriginFrameUrl,
  isEmptyLiveRegion,
  isLargeText,
  isPdfHref,
  isSameOriginFrameUrl,
  isSameOriginHref,
  alfaRuleToWcag,
  analyzeA11yTreeNode,
  flattenA11yTree,
  htmlcsCodeToWcag,
  htmlcsTypeToSeverity,
  parseAriaSnapshotYaml,
  lighthouseAuditToWcag,
  lighthouseScoreToSeverity,
  looksLikeTranscriptLink,
  mapIbmRuleToWcag,
  normalizeEngineRuleId,
  progressbarLacksName,
  requiredContrastRatio,
  requiredFieldLacksErrorAssociation,
  sampleMeetsAa,
  summarizePdfAutomation,
} from "./deep-audit-helpers.js";

describe("iframe origin helpers", () => {
  it("flags cross-origin embeds and ignores about:blank", () => {
    assert.equal(
      isCrossOriginFrameUrl("https://example.com/page", "https://player.vimeo.com/video/1"),
      true
    );
    assert.equal(isCrossOriginFrameUrl("https://example.com/page", "about:blank"), false);
    assert.equal(
      isSameOriginFrameUrl("https://example.com/page", "https://example.com/embed/x"),
      true
    );
    assert.equal(
      isSameOriginFrameUrl("https://example.com/page", "https://cdn.example.net/x"),
      false
    );
  });
});

describe("PDF href helpers", () => {
  it("detects PDF paths and query forms", () => {
    assert.equal(isPdfHref("/docs/a.pdf", "https://example.com/"), true);
    assert.equal(isPdfHref("https://example.com/a.PDF?dl=1", "https://example.com/"), true);
    assert.equal(isPdfHref("/about", "https://example.com/"), false);
    assert.equal(isPdfHref("mailto:a@b.com"), false);
  });

  it("scopes same-origin PDF inventory", () => {
    assert.equal(isSameOriginHref("https://example.com/a.pdf", "https://example.com/x"), true);
    assert.equal(isSameOriginHref("https://files.other.com/a.pdf", "https://example.com/x"), false);
  });

  it("describes inventory with samples", () => {
    const text = describePdfInventory(
      ["https://example.com/a.pdf", "https://example.com/b.pdf", "https://example.com/a.pdf"],
      1
    );
    assert.match(text, /Found 2 same-origin PDF/);
    assert.match(text, /PDF checker/);
    assert.match(text, /\(\+1 more\)/);
  });
});

describe("keyboard smoke analysis", () => {
  it("flags zero tab stops", () => {
    const a = analyzeKeyboardSmokeSamples([]);
    assert.equal(a.zeroTabStops, true);
    assert.equal(a.noVisibleFocus, false);
  });

  it("flags missing visible focus when stops exist", () => {
    const a = analyzeKeyboardSmokeSamples([
      { identity: "a#x", tag: "a", hasVisibleFocusIndicator: false, insideModal: false },
      { identity: "button", tag: "button", hasVisibleFocusIndicator: false, insideModal: false },
    ]);
    assert.equal(a.zeroTabStops, false);
    assert.equal(a.tabStopCount, 2);
    assert.equal(a.noVisibleFocus, true);
  });

  it("suspects focus trap when modal sticks on one stop", () => {
    const samples = Array.from({ length: 8 }, () => ({
      identity: "button.close",
      tag: "button",
      hasVisibleFocusIndicator: true,
      insideModal: true,
    }));
    const a = analyzeKeyboardSmokeSamples(samples, { modalPresent: true });
    assert.equal(a.focusTrapSuspicion, true);
  });

  it("flags modal with no focusables reached", () => {
    const samples = Array.from({ length: 4 }, (_, i) => ({
      identity: `a#${i}`,
      tag: "a",
      hasVisibleFocusIndicator: true,
      insideModal: false,
    }));
    const a = analyzeKeyboardSmokeSamples(samples, { modalPresent: true });
    assert.equal(a.modalNoFocusables, true);
  });
});

describe("PDF byte heuristics", () => {
  it("detects header, encrypt, markinfo, struct tree, text ops", () => {
    const raw =
      "%PDF-1.7\n1 0 obj<< /Type /Catalog /MarkInfo << /Marked true >> /StructTreeRoot 2 0 R /Encrypt 3 0 R >>\nendobj\nBT /F1 12 Tf (Hello) Tj ET\n%%EOF\n";
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    const h = analyzePdfByteHeuristics(bytes);
    assert.equal(h.hasPdfHeader, true);
    assert.equal(h.encrypted, true);
    assert.equal(h.hasMarkInfo, true);
    assert.equal(h.hasStructTreeRoot, true);
    assert.equal(h.hasTextOperators, true);
  });

  it("summarizes automation flags", () => {
    const s = summarizePdfAutomation({
      tagged: false,
      textLayer: true,
      encrypted: false,
      extractOk: true,
    });
    assert.match(s, /untagged/);
    assert.match(s, /text operators present/);
  });
});

describe("visual contrast math", () => {
  it("computes black-on-white as high contrast", () => {
    const ratio = contrastRatioRgb([0, 0, 0], [255, 255, 255]);
    assert.ok(ratio > 20);
    assert.equal(sampleMeetsAa(ratio, requiredContrastRatio(false)), true);
  });

  it("flags light-gray on white for normal text", () => {
    const ratio = contrastRatioRgb([200, 200, 200], [255, 255, 255]);
    assert.equal(sampleMeetsAa(ratio, requiredContrastRatio(false)), false);
  });

  it("treats 24px as large text", () => {
    assert.equal(isLargeText(24, 400), true);
    assert.equal(isLargeText(16, 400), false);
    assert.equal(requiredContrastRatio(true), 3);
  });
});

describe("media transcript heuristic", () => {
  it("detects transcript-like links", () => {
    assert.equal(looksLikeTranscriptLink("Download transcript", "/t.txt"), true);
    assert.equal(looksLikeTranscriptLink("captions.vtt", "captions.vtt"), true);
    assert.equal(looksLikeTranscriptLink("Contact us", "/contact"), false);
  });
});

describe("IBM Equal Access mapping", () => {
  it("maps levels and rule ids", () => {
    assert.equal(ibmLevelToFinding("pass"), null);
    assert.equal(ibmLevelToFinding("violation")?.severity, "serious");
    assert.equal(ibmLevelToFinding("potentialviolation")?.issueStatus, "needs_review");
    assert.equal(mapIbmRuleToWcag("img_alt_mime"), "1.1.1");
    assert.equal(mapIbmRuleToWcag("text_contrast_sufficient"), "1.4.3");
  });
});

describe("engine rule normalization / lighthouse / alfa / htmlcs", () => {
  it("strips engine prefixes for cross-dedupe", () => {
    assert.equal(normalizeEngineRuleId("lighthouse-button-name"), "button-name");
    assert.equal(normalizeEngineRuleId("custom-interaction-axe-image-alt"), "image-alt");
    assert.equal(normalizeEngineRuleId("ibm-img_alt_mime"), "img_alt_mime");
    assert.equal(normalizeEngineRuleId("alfa-r42"), "r42");
    assert.equal(normalizeEngineRuleId("htmlcs-Principle1-Guideline1_1-1_1_1-H37"), "principle1-guideline1_1-1_1_1-h37");
  });

  it("maps lighthouse audits and severity", () => {
    assert.equal(lighthouseAuditToWcag("button-name"), "4.1.2");
    assert.equal(lighthouseAuditToWcag("lighthouse-color-contrast"), "1.4.3");
    assert.equal(lighthouseScoreToSeverity(0), "serious");
    assert.equal(lighthouseScoreToSeverity(1), "minor");
  });

  it("maps HTMLCS codes and types", () => {
    assert.equal(htmlcsCodeToWcag("WCAG2AA.Principle1.Guideline1_1.1_1_1.H37"), "1.1.1");
    assert.equal(htmlcsTypeToSeverity(1).severity, "serious");
    assert.equal(htmlcsTypeToSeverity(2).issueStatus, "needs_review");
  });

  it("maps Alfa rule numbers", () => {
    assert.equal(alfaRuleToWcag("1"), "2.4.2");
    assert.equal(alfaRuleToWcag("42"), "4.1.2");
    assert.equal(alfaRuleToWcag("69"), "1.4.3");
  });

  it("flags unnamed interactive a11y-tree nodes", () => {
    const flags = analyzeA11yTreeNode({ role: "button", name: "", depth: 2 });
    assert.ok(flags.some((f) => f.ruleId === "a11y-tree-unnamed-button"));
    const flat = flattenA11yTree({
      role: "WebArea",
      name: "Demo",
      children: [{ role: "link", name: "" }],
    });
    assert.equal(flat.length, 2);
  });

  it("parses Playwright ariaSnapshot YAML", () => {
    const roots = parseAriaSnapshotYaml(`
- banner:
  - link "Skip to content"
- main:
  - heading "Welcome" [level=1]
  - button
`);
    assert.ok(roots.some((r) => r.role === "banner"));
    const main = roots.find((r) => r.role === "main");
    assert.ok(main?.children?.some((c) => c.role === "heading" && c.name === "Welcome"));
    assert.ok(main?.children?.some((c) => c.role === "button" && !c.name));
  });
});

describe("target size spacing", () => {
  it("flags sub-24px targets and tight adjacent pairs", () => {
    const issues = analyzeTargetSizeSpacing([
      { top: 0, left: 0, width: 16, height: 16, right: 16, bottom: 16 },
      { top: 0, left: 20, width: 16, height: 16, right: 36, bottom: 16 },
      { top: 100, left: 0, width: 48, height: 48, right: 48, bottom: 148 },
    ]);
    assert.ok(issues.some((i) => i.kind === "too-small"));
    assert.ok(issues.some((i) => i.kind === "too-close"));
  });
});

describe("reading order inversions", () => {
  it("counts DOM vs visual disagreements", () => {
    const n = countReadingOrderInversions([
      { domIndex: 0, top: 100, left: 0 },
      { domIndex: 1, top: 0, left: 0 },
      { domIndex: 2, top: 200, left: 0 },
    ]);
    assert.ok(n >= 1);
  });
});

describe("coverage gaps", () => {
  it("lists high-value unscanned links", () => {
    const gaps = findCoverageGaps(
      ["https://example.com/"],
      [
        "https://example.com/",
        "https://example.com/contact",
        "https://example.com/blog/deep/post",
        "https://example.com/about",
      ],
      { seedUrl: "https://example.com/", minScore: 150, maxGaps: 10 }
    );
    assert.ok(gaps.some((g) => g.url.includes("/contact")));
    assert.ok(gaps.some((g) => g.url.includes("/about")));
    assert.equal(
      gaps.some((g) => g.url.includes("/blog/deep")),
      false
    );
  });
});

describe("live region / form error helpers", () => {
  it("detects empty live regions and alert misuse", () => {
    assert.equal(
      isEmptyLiveRegion({
        ariaLive: "polite",
        role: null,
        textLength: 0,
        hasVisibleChildren: false,
      }),
      true
    );
    assert.equal(
      alertRoleMisuseHeuristic({
        role: "alert",
        ariaLive: null,
        textLength: 0,
        inDialog: false,
      }),
      true
    );
    assert.equal(
      progressbarLacksName({
        role: "progressbar",
        tag: "div",
        ariaLabel: null,
        ariaLabelledby: null,
        labelledbyResolves: false,
        title: null,
        textLength: 0,
      }),
      true
    );
  });

  it("flags required fields without error association hooks", () => {
    assert.equal(
      requiredFieldLacksErrorAssociation({
        required: true,
        ariaInvalid: null,
        ariaDescribedby: null,
        ariaErrormessage: null,
        describedbyResolves: false,
        errormessageResolves: false,
        hasAriaRequired: false,
      }),
      true
    );
    assert.equal(
      requiredFieldLacksErrorAssociation({
        required: true,
        ariaInvalid: "true",
        ariaDescribedby: "err1",
        ariaErrormessage: null,
        describedbyResolves: true,
        errormessageResolves: false,
        hasAriaRequired: false,
      }),
      false
    );
  });
});
