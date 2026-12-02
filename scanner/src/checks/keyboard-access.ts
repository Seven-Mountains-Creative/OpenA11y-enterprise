import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import type { CustomFinding } from "./types.js";

/**
 * Deterministic keyboard/focus heuristics that complement axe `tabindex` /
 * `scrollable-region-focusable` without adding new dependencies.
 */
export async function runKeyboardAccessChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate((cmpSel) => {
    const out: CustomFinding[] = [];
    const inConsent = (el: Element) => {
      try {
        return Boolean(el.closest(cmpSel));
      } catch {
        return false;
      }
    };
    const isVisible = (el: Element): boolean => {
      const st = getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return false;
      const r = (el as HTMLElement).getBoundingClientRect?.();
      return Boolean(r && r.width > 0.5 && r.height > 0.5);
    };

    document.querySelectorAll("[tabindex]").forEach((el, idx) => {
      if (idx > 200) return;
      if (inConsent(el) || !isVisible(el)) return;
      const raw = (el.getAttribute("tabindex") || "").trim();
      if (!raw) return;
      const n = Number(raw);
      if (!Number.isFinite(n) || n <= 0) return;
      out.push({
        ruleId: "custom-positive-tabindex",
        wcag: "2.4.3",
        description: `Positive \`tabindex="${raw}"\` changes natural focus order — prefer DOM order or \`tabindex="0"\` / \`-1\` (heuristic).`,
        severity: "moderate",
        selector: el.id ? `#${CSS.escape(el.id)}` : `${el.tagName.toLowerCase()}[tabindex="${raw}"]`,
        html: el.outerHTML.slice(0, 260),
      });
    });

    document.querySelectorAll("a[href='#'], a[href='']").forEach((el, idx) => {
      if (idx > 80) return;
      if (inConsent(el) || !isVisible(el)) return;
      const role = (el.getAttribute("role") || "").toLowerCase();
      if (role === "button") return;
      const onclick = el.getAttribute("onclick");
      const hasHandler = Boolean(onclick) || (el as HTMLElement).onclick != null;
      if (!hasHandler) return;
      out.push({
        ruleId: "custom-empty-hash-link-scripted",
        wcag: "2.1.1",
        description:
          "Scripted `<a href=\"#\">` / empty href used as a control — ensure a real button (or keyboard-operable role) is available (heuristic).",
        severity: "moderate",
        selector: "a[href='#']",
        html: el.outerHTML.slice(0, 260),
      });
    });

    return out;
  }, CONSENT_BANNER_CSS_SELECTORS);
}
