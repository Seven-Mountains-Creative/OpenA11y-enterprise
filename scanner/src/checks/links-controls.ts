import type { Page } from "playwright";
import type { CustomFinding } from "./types.js";

/** Links, buttons, dangerous href patterns, new-tab behavior. */
export async function runLinkControlChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate(() => {
    const out: CustomFinding[] = [];

    document.querySelectorAll('a[href^="javascript:"]').forEach((a, idx) => {
      if (idx > 40) return;
      out.push({
        ruleId: "custom-link-javascript-href",
        wcag: "4.1.2",
        description:
          "Link uses `javascript:` URL — ensure equivalent keyboard-operable behavior and that the control exposes a proper role/name.",
        severity: "moderate",
        selector: "a[href^='javascript:']",
        html: a.outerHTML.slice(0, 280),
      });
    });

    document.querySelectorAll("a[href], button").forEach((el, idx) => {
      if (idx > 400) return;
      const text = (el.textContent || "").replace(/\s+/g, " ").trim();
      const aria = el.getAttribute("aria-label")?.trim();
      const title = el.getAttribute("title")?.trim();
      if (!text && !aria && !title && el.tagName === "A") {
        const href = el.getAttribute("href") || "";
        if (!href || href === "#") {
          out.push({
            ruleId: "custom-link-empty-text",
            wcag: "2.4.4",
            description: "`<a>` with no discernible link text or `aria-label` (heuristic).",
            severity: "serious",
            selector: "a",
            html: el.outerHTML.slice(0, 280),
          });
        }
      }
      if (el.tagName === "BUTTON" && !text && !aria && !title) {
        const hasImg = el.querySelector("img[alt], svg");
        if (!hasImg) {
          out.push({
            ruleId: "custom-button-empty",
            wcag: "4.1.2",
            description: "`<button>` with no visible text or accessible name (heuristic).",
            severity: "serious",
            selector: "button",
            html: el.outerHTML.slice(0, 280),
          });
        }
      }
    });

    document.querySelectorAll('a[target="_blank"], area[target="_blank"]').forEach((a, idx) => {
      if (idx > 120) return;
      const href = (a.getAttribute("href") || "").trim().toLowerCase();
      if (href.startsWith("tel:") || href.startsWith("mailto:") || href.startsWith("sms:")) return;
      const rel = (a.getAttribute("rel") || "").toLowerCase();
      if (!/\bnoopener\b/.test(rel) && !/\bnoreferrer\b/.test(rel)) {
        out.push({
          ruleId: "custom-link-target-blank-noopener",
          wcag: "2.4.4",
          description:
            "Link opens in a new window (`target=_blank`) without `rel=\"noopener noreferrer\"` — review user disorientation, security, and whether advance warning is needed.",
          severity: "moderate",
          selector: "a[target='_blank']",
          html: a.outerHTML.slice(0, 260),
        });
      }
    });

    return out;
  });
}
