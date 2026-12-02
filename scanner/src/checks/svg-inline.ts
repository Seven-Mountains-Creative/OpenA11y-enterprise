import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import type { CustomFinding } from "./types.js";

/** Inline SVG graphics without titles (heuristic). */
export async function runSvgInlineChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate((cmpSel) => {
    const out: CustomFinding[] = [];
    document.querySelectorAll("svg").forEach((svg, idx) => {
      if (idx > 120) return;
      try {
        if (svg.closest(cmpSel)) return;
      } catch {
        /* ignore */
      }
      if (svg.closest("button, a, [role='button']")) return;
      if (
        svg.closest(
          "[aria-busy='true'], .elementor-loading, .e-loading, .loading, .spinner, [class*='loader'], [class*='loading']"
        )
      ) {
        return;
      }
      const ariaHidden = svg.getAttribute("aria-hidden");
      if (ariaHidden === "true") return;
      const role = (svg.getAttribute("role") || "").toLowerCase();
      const hasTitle = svg.querySelector("title") || svg.getAttribute("aria-label")?.trim();
      const labelledby = svg.getAttribute("aria-labelledby")?.trim();
      const isDecorative = role === "presentation" || role === "none";
      if (isDecorative) return;
      const w = svg.getBoundingClientRect().width;
      const h = svg.getBoundingClientRect().height;
      if (w < 24 && h < 24) return;
      if (!hasTitle && !labelledby) {
        out.push({
          ruleId: "custom-svg-missing-name",
          wcag: "1.1.1",
          description:
            "Large inline `<svg>` without `<title>`, `aria-label`, or `aria-labelledby` — if informative, provide a text alternative.",
          severity: "moderate",
          selector: "svg",
          html: svg.outerHTML.slice(0, 320),
        });
      }
    });
    return out;
  }, CONSENT_BANNER_CSS_SELECTORS);
}
