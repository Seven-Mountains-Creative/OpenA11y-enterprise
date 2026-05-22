import type { Page } from "playwright";
import type { CustomFinding } from "./types.js";

/** Skip link / main landmark heuristics, heading outline. */
export async function runLandmarkHeadingChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate(() => {
    const out: CustomFinding[] = [];
    const main = document.querySelector("main,[role='main'],#main,#content,[data-wcag-main]");
    const skip = Array.from(document.querySelectorAll('a[href^="#"]')).find((a) => {
      const t = (a.textContent || "").toLowerCase();
      return /skip|saltar|überspringen|aller au contenu|saltar al contenido/.test(t);
    });
    if (!skip && !main) {
      out.push({
        ruleId: "custom-skip-or-main",
        wcag: "2.4.1",
        description:
          "No obvious skip link and no obvious main landmark found (heuristic only — SPA patterns may differ).",
        severity: "moderate",
      });
    }

    const h1s = document.querySelectorAll("h1");
    if (h1s.length > 1) {
      out.push({
        ruleId: "custom-multiple-h1",
        wcag: "1.3.1",
        description: `Found ${h1s.length} \`<h1>\` elements — verify document outline; multiple top-level headings are often confusing.`,
        severity: "minor",
        selector: "h1",
      });
    }

    const hTags = Array.from(document.querySelectorAll("h1,h2,h3,h4,h5,h6")).map((h) =>
      Number(h.tagName.substring(1))
    );
    for (let i = 1; i < hTags.length; i++) {
      if (hTags[i] - hTags[i - 1] > 1) {
        out.push({
          ruleId: "custom-heading-skip",
          wcag: "1.3.1",
          description: `Heading level jumps from h${hTags[i - 1]} to h${hTags[i]} (may be valid; needs review).`,
          severity: "minor",
        });
        break;
      }
    }

    const regions = document.querySelectorAll(
      "main, [role='main'], [role='banner'], [role='contentinfo'], [role='navigation'], nav, aside, [role='complementary']"
    );
    if (regions.length === 0 && document.body && (document.body.textContent || "").trim().length > 400) {
      out.push({
        ruleId: "custom-no-landmarks",
        wcag: "1.3.1",
        description:
          "No common landmarks (`main`, `nav`, `banner`, etc.) detected on a long page — consider programmatic structure for AT users.",
        severity: "minor",
      });
    }

    return out;
  });
}
