import type { Page } from "playwright";
import type { CustomFinding } from "./types.js";

/** `fieldset` / `legend` grouping heuristics. */
export async function runFieldsetChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate(() => {
    const out: CustomFinding[] = [];
    document.querySelectorAll("fieldset").forEach((fs, idx) => {
      if (idx > 80) return;
      const controls = fs.querySelectorAll("input, select, textarea");
      if (controls.length >= 2 && !fs.querySelector("legend")) {
        out.push({
          ruleId: "custom-fieldset-no-legend",
          wcag: "1.3.1",
          description:
            "`<fieldset>` with multiple controls but no `<legend>` — group may lack an accessible name / description.",
          severity: "moderate",
          selector: "fieldset",
          html: fs.outerHTML.slice(0, 360),
        });
      }
    });
    return out;
  });
}
