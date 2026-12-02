import type { Page } from "playwright";
import {
  headingLevelsHaveSkip,
  isEmptyHeadingText,
  isValidLangTag,
} from "./detector-utils.js";
import type { CustomFinding } from "./types.js";

/**
 * WAVE-class structure: empty/skipped headings, main/banner/contentinfo, lang validity,
 * html role=presentation.
 */
export async function runStructureLandmarkChecks(page: Page): Promise<CustomFinding[]> {
  const snap = await page.evaluate(() => {
    const headings = Array.from(document.querySelectorAll("h1,h2,h3,h4,h5,h6,[role='heading']")).map(
      (h) => {
        const levelAttr = h.getAttribute("aria-level");
        const level = levelAttr
          ? parseInt(levelAttr, 10)
          : Number(h.tagName.substring(1)) || 0;
        const aria = (h.getAttribute("aria-label") || "").trim();
        const labelledby = (h.getAttribute("aria-labelledby") || "")
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent || "")
          .join(" ");
        const text = [h.textContent || "", aria, labelledby].join(" ").replace(/\s+/g, " ").trim();
        return {
          level,
          text,
          html: h.outerHTML.slice(0, 240),
          tag: h.tagName.toLowerCase(),
        };
      }
    );

    const mains = document.querySelectorAll("main, [role='main']");
    const banners = document.querySelectorAll("header, [role='banner']");
    // banner should be top-level-ish; still count for presence heuristic
    const contentinfos = document.querySelectorAll("footer, [role='contentinfo']");
    const navs = document.querySelectorAll("nav, [role='navigation']");

    const lang = (document.documentElement.getAttribute("lang") || "").trim();
    const htmlRole = (document.documentElement.getAttribute("role") || "").toLowerCase();
    const bodyTextLen = (document.body?.textContent || "").replace(/\s+/g, " ").trim().length;

    return {
      headings,
      mainCount: mains.length,
      bannerCount: banners.length,
      contentinfoCount: contentinfos.length,
      navCount: navs.length,
      lang,
      htmlRole,
      bodyTextLen,
      hasH1: document.querySelectorAll("h1, [role='heading'][aria-level='1']").length,
    };
  });

  const out: CustomFinding[] = [];

  for (const h of snap.headings) {
    if (!isEmptyHeadingText(h.text)) continue;
    out.push({
      ruleId: "custom-heading-empty",
      wcag: "1.3.1",
      description: `Empty heading (\`${h.tag}\`) — WAVE heading_empty.`,
      severity: "serious",
      selector: h.tag,
      html: h.html,
    });
    if (out.filter((f) => f.ruleId === "custom-heading-empty").length >= 40) break;
  }

  const levels = snap.headings.map((h) => h.level).filter((n) => n >= 1 && n <= 6);
  // Report every skip (up to a few), not just the first
  let skipCount = 0;
  for (let i = 1; i < levels.length && skipCount < 8; i++) {
    if (levels[i] - levels[i - 1] > 1) {
      out.push({
        ruleId: "custom-heading-level-skip",
        wcag: "1.3.1",
        description: `Heading level jumps from h${levels[i - 1]} to h${levels[i]} (WAVE heading_skipped — may be valid; needs review).`,
        severity: "minor",
        issueStatus: "needs_review",
      });
      skipCount++;
    }
  }
  // Keep helper referenced for unit-parity docs
  void headingLevelsHaveSkip(levels);

  if (snap.bodyTextLen > 400) {
    if (snap.mainCount === 0) {
      out.push({
        ruleId: "custom-main-missing",
        wcag: "1.3.1",
        description: "No `main` / `[role=main]` landmark on a content-heavy page (WAVE region / bypass heuristic).",
        severity: "moderate",
        issueStatus: "needs_review",
      });
    }
    if (snap.mainCount > 1) {
      out.push({
        ruleId: "custom-main-multiple",
        wcag: "1.3.1",
        description: `Found ${snap.mainCount} \`main\` / \`[role=main]\` landmarks — typically only one main per page.`,
        severity: "moderate",
      });
    }
    if (snap.bannerCount === 0) {
      out.push({
        ruleId: "custom-banner-missing",
        wcag: "1.3.1",
        description: "No `header` / `[role=banner]` detected on a long page — consider a banner landmark (alert).",
        severity: "minor",
        issueStatus: "needs_review",
      });
    }
    if (snap.contentinfoCount === 0) {
      out.push({
        ruleId: "custom-contentinfo-missing",
        wcag: "1.3.1",
        description: "No `footer` / `[role=contentinfo]` detected on a long page — consider a contentinfo landmark (alert).",
        severity: "minor",
        issueStatus: "needs_review",
      });
    }
    if (snap.hasH1 === 0) {
      out.push({
        ruleId: "custom-h1-missing",
        wcag: "1.3.1",
        description: "No `h1` (or `role=heading` aria-level=1) on a content-heavy page (WAVE h1_missing alert).",
        severity: "moderate",
        issueStatus: "needs_review",
      });
    }
    if (snap.headings.length === 0) {
      out.push({
        ruleId: "custom-heading-structure-missing",
        wcag: "1.3.1",
        description: "No heading elements on a long page (WAVE heading_missing alert).",
        severity: "moderate",
        issueStatus: "needs_review",
      });
    }
  }

  if (snap.lang && !isValidLangTag(snap.lang)) {
    out.push({
      ruleId: "custom-lang-invalid",
      wcag: "3.1.1",
      description: `\`<html lang="${snap.lang.slice(0, 40)}">\` is empty-looking or not a plausible BCP 47 language tag (WAVE language_missing/invalid).`,
      severity: "serious",
      selector: "html",
    });
  }

  if (snap.htmlRole === "presentation" || snap.htmlRole === "none") {
    out.push({
      ruleId: "custom-html-role-presentation",
      wcag: "1.3.1",
      description:
        "`<html role=\"presentation|none\">` strips document semantics — landmarks and structure may be unavailable to AT.",
      severity: "serious",
      selector: "html",
    });
  }

  return out;
}
