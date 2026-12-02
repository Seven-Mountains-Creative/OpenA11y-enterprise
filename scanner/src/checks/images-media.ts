import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import type { CustomFinding } from "./types.js";

/** Images, image maps, decorative vs informative heuristics. */
export async function runImageMediaChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate((cmpSel) => {
    const out: CustomFinding[] = [];
    const inConsent = (el: Element) => {
      try {
        return Boolean(el.closest(cmpSel));
      } catch {
        return false;
      }
    };
    const maxImg = 200;
    let imgIdx = 0;
    document.querySelectorAll("img").forEach((img) => {
      if (imgIdx++ > maxImg) return;
      if (inConsent(img)) return;
      const role = img.getAttribute("role");
      const alt = img.getAttribute("alt");
      if (role === "presentation" || role === "none") return;
      if (alt === null) {
        out.push({
          ruleId: "custom-img-alt-missing",
          wcag: "1.1.1",
          description: "`<img>` without `alt` attribute present.",
          severity: "serious",
          selector: "img",
          html: img.outerHTML.slice(0, 300),
        });
      } else if (alt === "" && img.getAttribute("aria-hidden") !== "true") {
        const w = (img as HTMLImageElement).naturalWidth || Number(img.getAttribute("width")) || 0;
        const h = (img as HTMLImageElement).naturalHeight || Number(img.getAttribute("height")) || 0;
        if (w > 80 && h > 80) {
          out.push({
            ruleId: "custom-img-empty-alt-large",
            wcag: "1.1.1",
            description:
              "Large `<img>` uses empty `alt` — confirm image is purely decorative; otherwise provide a text alternative.",
            severity: "minor",
            selector: "img",
            html: img.outerHTML.slice(0, 300),
          });
        }
      }
    });

    document.querySelectorAll("map area[href]").forEach((area, idx) => {
      if (idx > 80) return;
      if (inConsent(area)) return;
      const alt = area.getAttribute("alt");
      if (alt === null || !String(alt).trim()) {
        out.push({
          ruleId: "custom-area-alt-missing",
          wcag: "1.1.1",
          description: "`<area>` in an image map is missing non-empty `alt`.",
          severity: "serious",
          selector: "map area",
          html: area.outerHTML.slice(0, 240),
        });
      }
    });

    document.querySelectorAll("[role='img']").forEach((el, idx) => {
      if (idx > 80) return;
      if (inConsent(el)) return;
      const labelled =
        el.getAttribute("aria-label")?.trim() ||
        el.getAttribute("aria-labelledby")?.trim() ||
        el.querySelector("title,svg title");
      if (!labelled) {
        out.push({
          ruleId: "custom-role-img-no-name",
          wcag: "1.1.1",
          description: "`[role='img']` without obvious accessible name (`aria-label`, `aria-labelledby`, or `<title>`).",
          severity: "moderate",
          selector: "[role='img']",
          html: el.outerHTML.slice(0, 300),
        });
      }
    });

    return out;
  }, CONSENT_BANNER_CSS_SELECTORS);
}
