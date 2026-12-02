import type { Page } from "playwright";
import type { CustomFinding } from "./types.js";

/** `<html>`, `<title>`, charset, language, viewport zoom traps, meta refresh. */
export async function runDocumentMetaChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate(() => {
    const out: CustomFinding[] = [];
    const doc = document.documentElement;
    const lang = doc.getAttribute("lang");
    if (!lang || !lang.trim()) {
      out.push({
        ruleId: "custom-lang-missing",
        wcag: "3.1.1",
        description: "`<html>` is missing a `lang` attribute (quick heuristic).",
        severity: "serious",
        selector: "html",
        html: doc.outerHTML.slice(0, 200),
      });
    }
    const xmlLang = doc.getAttribute("xml:lang");
    if (xmlLang && lang && xmlLang.trim().toLowerCase().split("-")[0] !== lang.trim().toLowerCase().split("-")[0]) {
      out.push({
        ruleId: "custom-lang-xml-mismatch",
        wcag: "3.1.1",
        description: "`xml:lang` and `lang` appear to disagree on primary language subtag (heuristic).",
        severity: "moderate",
        selector: "html",
      });
    }

    const title = document.title?.trim();
    if (!title) {
      out.push({
        ruleId: "custom-title-missing",
        wcag: "2.4.2",
        description: "Document has no non-empty `<title>`.",
        severity: "serious",
        selector: "title",
      });
    }

    const charsetMeta = document.querySelector("meta[charset], meta[http-equiv='content-type' i]");
    if (!charsetMeta) {
      out.push({
        ruleId: "custom-charset-missing",
        wcag: "4.1.2",
        description:
          "No `<meta charset>` (or equivalent Content-Type) detected in DOM — verify document encoding is declared so text and markup parse predictably.",
        severity: "minor",
        selector: "head",
      });
    }

    const refresh = document.querySelector("meta[http-equiv='refresh' i]");
    if (refresh) {
      out.push({
        ruleId: "custom-meta-refresh",
        wcag: "2.2.2",
        description:
          "`<meta http-equiv=\"refresh\">` present — check for unexpected redirects or timed refresh that users cannot control (related to 2.2.1 / 2.2.2).",
        severity: "moderate",
        selector: "meta[http-equiv='refresh']",
        html: refresh.outerHTML.slice(0, 200),
      });
    }

    const viewport = document.querySelector("meta[name='viewport' i]");
    if (viewport) {
      const c = (viewport.getAttribute("content") || "").toLowerCase();
      if (/user-scalable\s*=\s*no/.test(c) || /maximum-scale\s*=\s*1/.test(c)) {
        out.push({
          ruleId: "custom-viewport-zoom-restricted",
          wcag: "1.4.4",
          description:
            "Viewport meta may restrict zoom or scaling (`user-scalable=no` / `maximum-scale=1`) — review against 1.4.4 Resize Text (and related mobile zoom expectations).",
          severity: "moderate",
          selector: "meta[name='viewport']",
          html: viewport.outerHTML.slice(0, 200),
        });
      }
    }

    return out;
  });
}
