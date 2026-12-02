import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import type { CustomFinding } from "./types.js";

/**
 * Broken skip links + broken same-page fragment targets (WAVE link_skip_broken / link_internal_broken).
 */
export async function runSkipAndAnchorChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate((cmpSel) => {
    const out: CustomFinding[] = [];
    const inConsent = (el: Element) => {
      try {
        return Boolean(el.closest(cmpSel));
      } catch {
        return false;
      }
    };

    function resolveFragmentTarget(hash: string): Element | null {
      const id = hash.replace(/^#/, "");
      if (!id) return null;
      try {
        const byId = document.getElementById(id);
        if (byId) return byId;
      } catch {
        /* invalid id */
      }
      const byName = document.querySelector(`a[name="${CSS.escape(id)}"]`);
      return byName;
    }

    function isFocusableTarget(el: Element): boolean {
      if (!(el instanceof HTMLElement)) return false;
      const tab = el.getAttribute("tabindex");
      if (tab !== null) {
        const n = parseInt(tab, 10);
        if (Number.isFinite(n) && n >= 0) return true;
      }
      if (el.matches("a[href], button, input, select, textarea, summary, [contenteditable='true']"))
        return true;
      // HTML5: any element with id can receive focus programmatically; WAVE wants keyboard-accessible.
      // Flag when display:none / visibility:hidden on the target.
      const st = getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden") return false;
      return true;
    }

    function isSkipLink(a: Element): boolean {
      const t = ((a.textContent || "") + " " + (a.getAttribute("aria-label") || "")).toLowerCase();
      return /skip|saltar|überspringen|passer\s+au|aller\s+au\s+contenu|jump\s+to|bypass/.test(t);
    }

    document.querySelectorAll('a[href^="#"]').forEach((a, idx) => {
      if (idx > 200) return;
      if (inConsent(a)) return;
      const href = (a.getAttribute("href") || "").trim();
      if (href === "#" || href === "#top" || href === "#!") return;
      const target = resolveFragmentTarget(href);
      const skip = isSkipLink(a);

      if (!target) {
        out.push({
          ruleId: skip ? "custom-skip-link-broken" : "custom-same-page-link-broken",
          wcag: skip ? "2.4.1" : "2.1.1",
          description: skip
            ? `Skip link href="${href.slice(0, 80)}" has no matching id/name target (WAVE link_skip_broken).`
            : `Same-page link href="${href.slice(0, 80)}" has no matching id/name target (WAVE link_internal_broken).`,
          severity: skip ? "serious" : "moderate",
          selector: "a[href^='#']",
          html: a.outerHTML.slice(0, 260),
          issueStatus: skip ? "warning" : "needs_review",
        });
        return;
      }

      if (skip) {
        const st = getComputedStyle(a);
        const linkHidden = st.display === "none" || st.visibility === "hidden";
        if (linkHidden) {
          out.push({
            ruleId: "custom-skip-link-not-keyboard-accessible",
            wcag: "2.4.1",
            description:
              "Skip link is permanently hidden with `display:none` / `visibility:hidden` — keyboard users cannot reach it (WAVE link_skip_broken).",
            severity: "serious",
            selector: "a[href^='#']",
            html: a.outerHTML.slice(0, 260),
          });
        }
        if (!isFocusableTarget(target)) {
          out.push({
            ruleId: "custom-skip-link-target-not-focusable",
            wcag: "2.4.1",
            description: `Skip link target "${href.slice(0, 80)}" exists but is not keyboard-focusable / is hidden — focus may not move usefully.`,
            severity: "serious",
            selector: "a[href^='#']",
            html: a.outerHTML.slice(0, 260),
            issueStatus: "needs_review",
          });
        }
      }
    });

    return out;
  }, CONSENT_BANNER_CSS_SELECTORS);
}
