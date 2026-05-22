import type { Page } from "playwright";
import type { CustomFinding } from "./types.js";

/** `aria-hidden` subtrees containing focusable elements, invalid live region tokens. */
export async function runAriaLiveHiddenChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate(() => {
    const out: CustomFinding[] = [];

    function isPotentiallyFocusable(el: Element): boolean {
      if (!(el instanceof HTMLElement)) return false;
      if (el.matches("input[type='hidden'], [disabled], [data-wcag-ignore-focusable]")) return false;
      if (el.matches("a[href], button, input, select, textarea, summary, [contenteditable='true']"))
        return true;
      const tb = el.getAttribute("tabindex");
      if (tb !== null) {
        const n = parseInt(tb, 10);
        if (Number.isFinite(n) && n >= 0) return true;
      }
      return false;
    }

    const isVisible = (el: Element): boolean => {
      const st = getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return false;
      const r = (el as HTMLElement).getBoundingClientRect?.();
      return Boolean(r && r.width > 0.5 && r.height > 0.5);
    };

    document.querySelectorAll('[aria-hidden="true"]').forEach((root, idx) => {
      if (idx > 200) return;
      if (!isVisible(root)) return;
      const bad = Array.from(root.querySelectorAll("*")).some((el) => {
        if (!isPotentiallyFocusable(el) || !root.contains(el)) return false;
        if (!isVisible(el)) return false;
        const tb = el.getAttribute("tabindex");
        if (tb === "-1") return false;
        return true;
      });
      if (bad) {
        out.push({
          ruleId: "custom-aria-hidden-focusable-inside",
          wcag: "4.1.2",
          description:
            "`aria-hidden=\"true\"` subtree contains a potentially focusable element — AT may hide content the user can still reach.",
          severity: "serious",
          selector: "[aria-hidden='true']",
          html: root.outerHTML.slice(0, 320),
        });
      }
    });

    document.querySelectorAll("[aria-live]").forEach((el, idx) => {
      if (idx > 80) return;
      const v = (el.getAttribute("aria-live") || "").toLowerCase().trim();
      if (v && v !== "off" && v !== "polite" && v !== "assertive") {
        out.push({
          ruleId: "custom-aria-live-invalid",
          wcag: "4.1.3",
          description: `\`aria-live="${v}"\` is not a valid token (use \`off\`, \`polite\`, or \`assertive\`).`,
          severity: "moderate",
          selector: "[aria-live]",
          html: el.outerHTML.slice(0, 260),
        });
      }
    });

    return out;
  });
}
