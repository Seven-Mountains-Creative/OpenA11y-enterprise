import type { Page } from "playwright";
import type { CustomFinding } from "./types.js";

/** WAVE-class table heuristics: empty th, layout tables, missing scope on complex headers. */
export async function runTablesExtraChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate(() => {
    const out: CustomFinding[] = [];

    document.querySelectorAll("table").forEach((table, idx) => {
      if (idx > 60) return;
      const role = (table.getAttribute("role") || "").toLowerCase();
      if (role === "presentation" || role === "none") {
        out.push({
          ruleId: "custom-table-layout-marked",
          wcag: "1.3.1",
          description:
            "`<table role=\"presentation|none\">` — confirm layout-only use and that no data relationships are lost (WAVE table_layout alert).",
          severity: "minor",
          selector: "table",
          html: table.outerHTML.slice(0, 280),
          issueStatus: "needs_review",
        });
        return;
      }

      const ths = Array.from(table.querySelectorAll("th"));
      for (const th of ths.slice(0, 40)) {
        const text = (th.textContent || "").replace(/\s+/g, " ").trim();
        const aria = (th.getAttribute("aria-label") || "").trim();
        const labelledby = (th.getAttribute("aria-labelledby") || "").trim();
        if (!text && !aria && !labelledby) {
          out.push({
            ruleId: "custom-th-empty",
            wcag: "1.3.1",
            description: "Empty `<th>` (WAVE th_empty).",
            severity: "serious",
            selector: "th",
            html: th.outerHTML.slice(0, 220),
          });
        }
      }

      const rows = table.querySelectorAll("tr");
      const cells = table.querySelectorAll("td, th");
      const hasTh = ths.length > 0;
      const nestedTables = table.querySelectorAll("table").length;

      // Layout table heuristic: no th, few rows, many presentational attrs / nested
      const border = (table.getAttribute("border") || "").trim();
      const width = table.getAttribute("width");
      const cellpadding = table.getAttribute("cellpadding");
      const looksLayout =
        !hasTh &&
        rows.length >= 1 &&
        rows.length <= 6 &&
        (nestedTables > 0 ||
          border === "0" ||
          cellpadding != null ||
          width != null ||
          /layout|grid|wrapper/i.test(table.className || ""));

      if (looksLayout && cells.length >= 2) {
        out.push({
          ruleId: "custom-table-likely-layout",
          wcag: "1.3.1",
          description:
            "Table looks like a layout table (no headers; presentational attributes / nesting) — prefer CSS layout; if data, add headers (WAVE table_layout).",
          severity: "moderate",
          selector: "table",
          html: table.outerHTML.slice(0, 320),
          issueStatus: "needs_review",
        });
      }

      // Complex data table: multiple th rows or rowspan/colspan without scope/headers
      const hasSpan = table.querySelector("th[rowspan], th[colspan], td[headers]");
      const headerRows = table.querySelectorAll("thead tr, tr:has(th)").length;
      if (hasTh && (hasSpan || headerRows > 1)) {
        const scoped = table.querySelector("th[scope], td[headers], th[id]");
        if (!scoped) {
          out.push({
            ruleId: "custom-table-complex-no-scope",
            wcag: "1.3.1",
            description:
              "Complex data table (spans / multiple header rows) without `scope`, `headers`, or header `id` associations — verify AT cell-header mapping.",
            severity: "moderate",
            selector: "table",
            html: table.outerHTML.slice(0, 320),
            issueStatus: "needs_review",
          });
        }
      }
    });

    // Possible list: lines starting with bullets in a single text block (light heuristic)
    document.querySelectorAll("p, div").forEach((el, idx) => {
      if (idx > 80) return;
      if (el.closest("ul, ol, li, table, pre, code")) return;
      const text = (el.textContent || "").trim();
      if (text.length < 20 || text.length > 800) return;
      const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
      if (lines.length < 3) return;
      const bulletish = lines.filter((l) => /^([*\-•–]|\d+[.)]|[a-z][.)])\s+\S/i.test(l));
      if (bulletish.length >= 3 && bulletish.length >= lines.length - 1) {
        out.push({
          ruleId: "custom-list-possible",
          wcag: "1.3.1",
          description:
            "Text appears to be a list without `<ul>`/`<ol>` semantics (WAVE list_possible alert).",
          severity: "minor",
          selector: el.tagName.toLowerCase(),
          html: el.outerHTML.slice(0, 280),
          issueStatus: "needs_review",
        });
      }
    });

    return out;
  });
}
