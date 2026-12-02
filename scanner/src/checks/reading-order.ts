import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import { countReadingOrderInversions } from "./deep-audit-helpers.js";
import type { CustomFinding } from "./types.js";

const SAMPLE_N = 40;

/**
 * Sample focusable controls: compare DOM order vs visual top-left order.
 * Flags strong mismatches (CSS order / flex/grid reordering heuristics).
 */
export async function runReadingOrderChecks(page: Page): Promise<CustomFinding[]> {
  const snap = await page
    .evaluate(
      ({ cmpSel, max }) => {
        const inConsent = (el: Element) => {
          try {
            return Boolean(el.closest(cmpSel));
          } catch {
            return false;
          }
        };
        const sel =
          "a[href], button:not([disabled]), input:not([type='hidden']):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1']), summary, [role='button'], [role='link'], [role='tab']";
        const nodes = Array.from(document.querySelectorAll(sel));
        const samples: Array<{
          domIndex: number;
          top: number;
          left: number;
          html: string;
          tag: string;
        }> = [];
        let domIndex = 0;
        for (const el of nodes) {
          if (samples.length >= max) break;
          if (inConsent(el)) continue;
          const st = getComputedStyle(el);
          if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) continue;
          const r = (el as HTMLElement).getBoundingClientRect();
          if (r.width < 2 || r.height < 2) continue;
          // Skip off-screen
          if (r.bottom < 0 || r.top > window.innerHeight * 3) continue;
          samples.push({
            domIndex: domIndex++,
            top: r.top,
            left: r.left,
            html: (el as HTMLElement).outerHTML.slice(0, 180),
            tag: el.tagName.toLowerCase(),
          });
        }
        return samples;
      },
      { cmpSel: CONSENT_BANNER_CSS_SELECTORS, max: SAMPLE_N }
    )
    .catch(() => [] as Array<{ domIndex: number; top: number; left: number; html: string; tag: string }>);

  const inversions = countReadingOrderInversions(snap);
  const out: CustomFinding[] = [];

  if (inversions >= 3) {
    out.push({
      ruleId: "custom-reading-order-mismatch",
      wcag: "1.3.2",
      description: `Focusable control reading order: ${inversions} adjacent DOM-order pair(s) disagree with visual top-left order (sampled ${snap.length} controls). Check flex/grid \`order\`, absolute positioning, or CSS that reorders content.`,
      severity: "moderate",
      issueStatus: "needs_review",
      reproductionSteps: [
        `Open ${page.url()}`,
        "Tab through focusable controls and compare to visual left-to-right / top-to-bottom reading order.",
      ],
    });

    // Surface a few concrete pair examples
    const visual = [...snap].sort((a, b) => {
      if (Math.abs(a.top - b.top) > 12) return a.top - b.top;
      return a.left - b.left;
    });
    const rank = new Map(visual.map((s, i) => [s.domIndex, i]));
    let shown = 0;
    for (let i = 0; i < snap.length - 1 && shown < 5; i++) {
      const a = snap[i]!;
      const b = snap[i + 1]!;
      const ra = rank.get(a.domIndex) ?? i;
      const rb = rank.get(b.domIndex) ?? i + 1;
      if (ra > rb && (Math.abs(a.top - b.top) > 12 || a.left > b.left + 40)) {
        out.push({
          ruleId: "custom-reading-order-pair",
          wcag: "2.4.3",
          description: `DOM-adjacent \`<${a.tag}>\` appears visually after \`<${b.tag}>\` (possible focus order mismatch).`,
          severity: "moderate",
          html: `${a.html} || ${b.html}`.slice(0, 360),
          issueStatus: "needs_review",
        });
        shown += 1;
      }
    }
  }

  return out;
}
