import type { Page } from "playwright";
import type { CustomFinding } from "./types.js";

/** Duplicate IDs and similar robustness issues. */
export async function runRobustDomChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate(() => {
    const out: CustomFinding[] = [];
    const counts = new Map<string, Element[]>();
    document.querySelectorAll("[id]").forEach((el) => {
      const id = el.getAttribute("id");
      if (!id?.trim()) return;
      const arr = counts.get(id) ?? [];
      arr.push(el);
      counts.set(id, arr);
    });
    const isVisible = (el: Element): boolean => {
      const st = getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return false;
      const r = (el as HTMLElement).getBoundingClientRect?.();
      return Boolean(r && r.width > 0.5 && r.height > 0.5);
    };

    for (const [id, els] of counts) {
      if (els.length < 2) continue;
      const visible = els.filter(isVisible);
      if (visible.length < 2) continue;
      out.push({
        ruleId: "custom-duplicate-id",
        wcag: "4.1.2",
        description: `Duplicate \`id=\"${id.slice(0, 120)}\"\` on ${visible.length} visible elements (${els.length} in DOM) — common with responsive Elementor headers; fix if both can reach assistive tech at once.`,
        severity: "serious",
        selector: `#${id.slice(0, 60)}`,
        html: els[0].outerHTML.slice(0, 200),
      });
    }
    return out;
  });
}
