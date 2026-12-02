import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import { analyzeTargetSizeSpacing } from "./deep-audit-helpers.js";
import type { CustomFinding } from "./types.js";

/**
 * WCAG 2.5.8-style target size / spacing beyond axe's 44px-oriented heuristics.
 * Flags controls under 24×24 CSS px and small adjacent targets with tight gaps.
 */
export async function runTargetSizeSpacingChecks(page: Page): Promise<CustomFinding[]> {
  const snap = await page
    .evaluate((cmpSel) => {
      const inConsent = (el: Element) => {
        try {
          return Boolean(el.closest(cmpSel));
        } catch {
          return false;
        }
      };
      const sel = [
        "a[href]",
        "button",
        "input:not([type='hidden'])",
        "select",
        "textarea",
        "summary",
        "[role='button']",
        "[role='link']",
        "[role='menuitem']",
        "[role='tab']",
        "[role='checkbox']",
        "[role='radio']",
        "[role='switch']",
        "[tabindex]:not([tabindex='-1'])",
      ].join(", ");

      const nodes = Array.from(document.querySelectorAll(sel)).slice(0, 180);
      const rects: Array<{
        top: number;
        left: number;
        width: number;
        height: number;
        right: number;
        bottom: number;
        html: string;
        tag: string;
      }> = [];

      for (const el of nodes) {
        if (inConsent(el)) continue;
        const st = getComputedStyle(el);
        if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) continue;
        const r = (el as HTMLElement).getBoundingClientRect();
        if (r.width < 0.5 || r.height < 0.5) continue;
        // Skip obvious full-bleed links / large CTA blocks
        if (r.width > 320 || r.height > 120) continue;
        rects.push({
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
          right: r.right,
          bottom: r.bottom,
          html: (el as HTMLElement).outerHTML.slice(0, 220),
          tag: el.tagName.toLowerCase(),
        });
      }
      return rects;
    }, CONSENT_BANNER_CSS_SELECTORS)
    .catch(() => [] as Array<{
      top: number;
      left: number;
      width: number;
      height: number;
      right: number;
      bottom: number;
      html: string;
      tag: string;
    }>);

  const issues = analyzeTargetSizeSpacing(snap, { minSize: 24, maxPairs: 35 });
  const out: CustomFinding[] = [];
  const seenSmall = new Set<number>();

  for (const issue of issues) {
    if (issue.kind === "too-small") {
      if (seenSmall.has(issue.aIndex)) continue;
      seenSmall.add(issue.aIndex);
      const node = snap[issue.aIndex];
      if (!node) continue;
      out.push({
        ruleId: "custom-target-size-too-small",
        wcag: "2.5.8",
        description: `Interactive \`<${node.tag}>\` target is ${Math.round(issue.aW)}×${Math.round(issue.aH)} CSS px (under 24×24 for 2.5.8 Target Size Minimum).`,
        severity: "moderate",
        html: node.html,
        issueStatus: "needs_review",
      });
    } else {
      const a = snap[issue.aIndex];
      const b = snap[issue.bIndex];
      if (!a || !b) continue;
      out.push({
        ruleId: "custom-target-size-too-close",
        wcag: "2.5.8",
        description: `Adjacent interactive controls (\`<${a.tag}>\` / \`<${b.tag}>\`) are ~${issue.gap}px apart with at least one under 24×24 — spacing exception may fail.`,
        severity: "moderate",
        html: `${a.html} || ${b.html}`.slice(0, 360),
        issueStatus: "needs_review",
      });
    }
    if (out.length >= 40) break;
  }

  return out;
}
