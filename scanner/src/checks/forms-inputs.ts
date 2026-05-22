import type { Page } from "playwright";
import type { CustomFinding } from "./types.js";

/** Labels, names on controls, tabindex, orphan labels. */
export async function runFormInputChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate((escapeFnSrc: string) => {
    const esc =
      escapeFnSrc === "css"
        ? (id: string) => ((globalThis as unknown as { CSS?: { escape?: (s: string) => string } }).CSS?.escape?.(id) ?? id)
        : (id: string) => id.replace(/\\/g, "\\\\").replace(/"/g, '\\"');

    const out: CustomFinding[] = [];

    function visible(el: Element): boolean {
      const st = getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return false;
      const r = (el as HTMLElement).getBoundingClientRect?.();
      if (r && r.width < 0.5 && r.height < 0.5) return false;
      return true;
    }

    function hasAccessibleName(el: Element): boolean {
      if (el.getAttribute("aria-label")?.trim()) return true;
      const lby = el.getAttribute("aria-labelledby");
      if (lby) {
        const parts = lby.split(/\s+/).filter(Boolean);
        for (const id of parts) {
          const ref = document.getElementById(id);
          if (ref && (ref.textContent || "").trim()) return true;
        }
      }
      if (el.getAttribute("title")?.trim()) return true;
      if (el.tagName === "INPUT") {
        const typ = (el.getAttribute("type") || "text").toLowerCase();
        if (typ === "hidden" || typ === "submit" || typ === "button" || typ === "reset" || typ === "image")
          return true;
      }
      if (el.tagName === "SELECT" || el.tagName === "TEXTAREA") {
        /* continue */
      }
      if (el.closest("label") && (el.closest("label")!.textContent || "").trim()) return true;
      const id = el.getAttribute("id");
      if (id) {
        const lab = document.querySelector(`label[for="${esc(id)}"]`);
        if (lab && (lab.textContent || "").trim()) return true;
      }
      if (el.getAttribute("placeholder")?.trim()) return true;
      return false;
    }

    document.querySelectorAll("label[for]").forEach((lab, idx) => {
      if (idx > 200) return;
      const fid = lab.getAttribute("for");
      if (!fid?.trim()) return;
      if (!document.getElementById(fid)) {
        out.push({
          ruleId: "custom-label-for-broken",
          wcag: "3.3.2",
          description: `\`<label for=\"${fid.slice(0, 80)}\">\` references a missing \`id\`.`,
          severity: "serious",
          selector: "label[for]",
          html: lab.outerHTML.slice(0, 240),
        });
      }
    });

    document.querySelectorAll("input, select, textarea").forEach((el, idx) => {
      if (idx > 350) return;
      if (!visible(el)) return;
      if (!hasAccessibleName(el)) {
        out.push({
          ruleId: "custom-control-missing-name",
          wcag: "4.1.2",
          description: `Visible \`<${el.tagName.toLowerCase()}>\` may lack an accessible name (label / aria-label / aria-labelledby heuristic).`,
          severity: "serious",
          selector: el.tagName.toLowerCase(),
          html: el.outerHTML.slice(0, 320),
        });
      }
    });

    document.querySelectorAll("[tabindex]").forEach((el, idx) => {
      if (idx > 120) return;
      const raw = el.getAttribute("tabindex");
      const n = raw === null ? 0 : parseInt(raw, 10);
      if (Number.isFinite(n) && n > 0) {
        out.push({
          ruleId: "custom-positive-tabindex",
          wcag: "2.4.3",
          description: `\`tabindex="${n}"\` — positive tabindex disrupts natural focus order; prefer DOM order or \`tabindex="0"\`.`,
          severity: "moderate",
          selector: "[tabindex]",
          html: el.outerHTML.slice(0, 240),
        });
      }
    });

    return out;
  }, typeof CSS !== "undefined" && typeof CSS.escape === "function" ? "css" : "fallback");
}
