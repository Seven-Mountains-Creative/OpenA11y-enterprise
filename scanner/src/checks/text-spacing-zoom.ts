import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import { WCAG_TEXT_SPACING_CSS } from "./deep-audit-helpers.js";
import type { CustomFinding } from "./types.js";

const STYLE_ID = "wcag-internal-deep-text-spacing";

/**
 * Inject WCAG 1.4.12 text-spacing CSS (+ optional text zoom) and flag overflow / clip / overlap heuristics.
 * INTERNAL_DEEP pack.
 */
export async function runTextSpacingZoomPack(page: Page): Promise<CustomFinding[]> {
  const out: CustomFinding[] = [];
  const pageUrl = page.url();

  try {
    await page.evaluate(
      ({ id, css }) => {
        let el = document.getElementById(id) as HTMLStyleElement | null;
        if (!el) {
          el = document.createElement("style");
          el.id = id;
          document.documentElement.appendChild(el);
        }
        el.textContent = css;
      },
      { id: STYLE_ID, css: WCAG_TEXT_SPACING_CSS }
    );
  } catch {
    /* continue with zoom-only path */
  }

  // Mild text zoom via documentElement font-size (≈ 200% content scale heuristic without full browser zoom API)
  let prevFont = "";
  try {
    prevFont = await page.evaluate(() => {
      const prev = document.documentElement.style.fontSize;
      const computed = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      document.documentElement.style.fontSize = `${computed * 1.5}px`;
      return prev;
    });
  } catch {
    /* optional */
  }

  await page.waitForTimeout(120);

  const snap = await page
    .evaluate((cmpSel) => {
      const inConsent = (el: Element) => {
        try {
          return Boolean(el.closest(cmpSel));
        } catch {
          return false;
        }
      };
      const overflow: Array<{ tag: string; html: string; reason: string }> = [];
      const clipped: Array<{ tag: string; html: string }> = [];
      const overlap: Array<{ a: string; b: string }> = [];

      const candidates = Array.from(
        document.querySelectorAll("p, li, h1, h2, h3, h4, label, a, button, td, th, span, .btn, [role='button']")
      ).slice(0, 220);

      const boxes: Array<{ el: Element; r: DOMRect; html: string }> = [];

      for (const el of candidates) {
        if (inConsent(el)) continue;
        const st = getComputedStyle(el);
        if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) continue;
        const r = (el as HTMLElement).getBoundingClientRect();
        if (r.width < 4 || r.height < 4) continue;

        if (st.overflow === "hidden" || st.overflowX === "hidden" || st.overflowY === "hidden" || st.textOverflow === "ellipsis") {
          const scrollW = (el as HTMLElement).scrollWidth;
          const clientW = (el as HTMLElement).clientWidth;
          if (scrollW > clientW + 8) {
            clipped.push({
              tag: el.tagName.toLowerCase(),
              html: (el as HTMLElement).outerHTML.slice(0, 220),
            });
          }
        }

        if (r.right > window.innerWidth + 4 || r.bottom > document.documentElement.scrollHeight) {
          overflow.push({
            tag: el.tagName.toLowerCase(),
            html: (el as HTMLElement).outerHTML.slice(0, 220),
            reason: "extends past viewport / document edge after text-spacing",
          });
        }

        boxes.push({ el, r, html: (el as HTMLElement).outerHTML.slice(0, 160) });
      }

      // Crude overlap: two text boxes heavily intersect with different parents
      for (let i = 0; i < boxes.length && overlap.length < 12; i++) {
        for (let j = i + 1; j < Math.min(boxes.length, i + 30) && overlap.length < 12; j++) {
          const a = boxes[i]!;
          const b = boxes[j]!;
          if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
          const ix = Math.max(
            0,
            Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
          );
          const iy = Math.max(
            0,
            Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
          );
          const area = ix * iy;
          if (area > 80 && ix > 20 && iy > 12) {
            overlap.push({ a: a.html, b: b.html });
          }
        }
      }

      const docOverflow =
        document.documentElement.scrollWidth - document.documentElement.clientWidth;

      return {
        overflow: overflow.slice(0, 15),
        clipped: clipped.slice(0, 15),
        overlap: overlap.slice(0, 10),
        docOverflow,
      };
    }, CONSENT_BANNER_CSS_SELECTORS)
    .catch(() => ({
      overflow: [] as Array<{ tag: string; html: string; reason: string }>,
      clipped: [] as Array<{ tag: string; html: string }>,
      overlap: [] as Array<{ a: string; b: string }>,
      docOverflow: 0,
    }));

  if (snap.docOverflow > 24) {
    out.push({
      ruleId: "custom-text-spacing-doc-overflow",
      wcag: "1.4.12",
      description: `After WCAG 1.4.12 text-spacing CSS + ~150% root font-size, document horizontal overflow ≈ ${Math.round(snap.docOverflow)}px (${pageUrl}).`,
      severity: "moderate",
      issueStatus: "needs_review",
    });
  }

  for (const c of snap.clipped) {
    out.push({
      ruleId: "custom-text-spacing-clipped",
      wcag: "1.4.12",
      description: `Text in \`<${c.tag}>\` appears clipped/truncated after text-spacing injection (overflow hidden + scrollWidth > clientWidth).`,
      severity: "moderate",
      html: c.html,
      issueStatus: "needs_review",
    });
  }

  for (const o of snap.overflow) {
    out.push({
      ruleId: "custom-text-spacing-overflow",
      wcag: "1.4.12",
      description: `\`<${o.tag}>\` ${o.reason}.`,
      severity: "moderate",
      html: o.html,
      issueStatus: "needs_review",
    });
  }

  for (const pair of snap.overlap) {
    out.push({
      ruleId: "custom-text-spacing-overlap",
      wcag: "1.4.12",
      description: "Two text/control boxes overlap after text-spacing / zoom injection (heuristic).",
      severity: "moderate",
      html: `${pair.a} || ${pair.b}`.slice(0, 320),
      issueStatus: "needs_review",
    });
  }

  // Cleanup
  try {
    await page.evaluate(
      ({ id, prevFont }) => {
        document.getElementById(id)?.remove();
        document.documentElement.style.fontSize = prevFont;
      },
      { id: STYLE_ID, prevFont }
    );
  } catch {
    /* ignore */
  }

  if (out.length === 0) {
    out.push({
      ruleId: "custom-text-spacing-zoom-summary",
      wcag: "1.4.12",
      description: `Text-spacing / zoom pack ran with no overflow/clip/overlap heuristics flagged (${pageUrl}).`,
      severity: "minor",
      issueStatus: "needs_review",
    });
  }

  return out;
}
