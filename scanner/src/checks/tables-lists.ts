import type { Page } from "playwright";
import type { CustomFinding } from "./types.js";

/** Data tables vs layout tables (heuristics). */
export async function runTableListChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate(() => {
    const out: CustomFinding[] = [];
    document.querySelectorAll("table").forEach((table, idx) => {
      if (idx > 80) return;
      const role = (table.getAttribute("role") || "").toLowerCase();
      if (role === "presentation" || role === "none") return;
      const hasTh = table.querySelector("th,[role='columnheader'],[role='rowheader']");
      const rows = table.querySelectorAll("tr");
      if (rows.length >= 2 && !hasTh) {
        out.push({
          ruleId: "custom-table-no-headers",
          wcag: "1.3.1",
          description:
            "`<table>` with multiple rows but no `<th>` / columnheader / rowheader — confirm this is not a data table needing headers.",
          severity: "moderate",
          selector: "table",
          html: table.outerHTML.slice(0, 400),
        });
      }
      const cap = table.querySelector("caption");
      const aria =
        table.getAttribute("aria-label")?.trim() || table.getAttribute("aria-labelledby")?.trim();
      if (rows.length >= 3 && !cap && !aria && hasTh) {
        out.push({
          ruleId: "custom-table-no-caption",
          wcag: "1.3.1",
          description:
            "Data-like `<table>` has headers but no `<caption>` or `aria-label` / `aria-labelledby` — consider programmatic table name for context.",
          severity: "minor",
          selector: "table",
          html: table.outerHTML.slice(0, 320),
        });
      }
    });

    return out;
  });
}
