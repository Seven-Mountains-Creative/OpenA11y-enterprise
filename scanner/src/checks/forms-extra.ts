import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import type { CustomFinding } from "./types.js";

/**
 * WAVE-class form extras: multiple labels, empty labels, orphaned labels,
 * radio/checkbox groups without fieldset/legend.
 */
export async function runFormsExtraChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate((cmpSel) => {
    const out: CustomFinding[] = [];
    const inConsent = (el: Element) => {
      try {
        return Boolean(el.closest(cmpSel));
      } catch {
        return false;
      }
    };
    const visible = (el: Element): boolean => {
      const st = getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return false;
      const r = (el as HTMLElement).getBoundingClientRect?.();
      return Boolean(r && r.width > 0.5 && r.height > 0.5);
    };
    const textOf = (el: Element | null) => (el?.textContent || "").replace(/\s+/g, " ").trim();

    // Empty labels
    document.querySelectorAll("label").forEach((lab, idx) => {
      if (idx > 200) return;
      if (inConsent(lab) || !visible(lab)) return;
      const t = textOf(lab);
      const aria = (lab.getAttribute("aria-label") || "").trim();
      const imgAlt = Array.from(lab.querySelectorAll("img[alt]"))
        .map((i) => (i.getAttribute("alt") || "").trim())
        .join("");
      if (!t && !aria && !imgAlt) {
        out.push({
          ruleId: "custom-label-empty",
          wcag: "3.3.2",
          description: "Empty `<label>` with no text / image alt (WAVE label_empty).",
          severity: "serious",
          selector: "label",
          html: lab.outerHTML.slice(0, 240),
        });
      }
    });

    // Multiple labels pointing at the same control id
    const forMap = new Map<string, Element[]>();
    document.querySelectorAll("label[for]").forEach((lab) => {
      const fid = (lab.getAttribute("for") || "").trim();
      if (!fid) return;
      const arr = forMap.get(fid) ?? [];
      arr.push(lab);
      forMap.set(fid, arr);
    });
    for (const [fid, labs] of forMap) {
      if (labs.length < 2) continue;
      const target = document.getElementById(fid);
      if (!target || inConsent(target)) continue;
      out.push({
        ruleId: "custom-label-multiple",
        wcag: "3.3.2",
        description: `Multiple \`<label for="${fid.slice(0, 60)}">\` elements reference the same control (WAVE label_multiple).`,
        severity: "moderate",
        selector: "label[for]",
        html: labs[0].outerHTML.slice(0, 240),
        issueStatus: "needs_review",
      });
      if (out.filter((f) => f.ruleId === "custom-label-multiple").length >= 30) break;
    }

    // Orphaned labels: for= exists but also wraps a different control, or for= target is not a labelable control
    document.querySelectorAll("label[for]").forEach((lab, idx) => {
      if (idx > 150) return;
      if (inConsent(lab) || !visible(lab)) return;
      const fid = (lab.getAttribute("for") || "").trim();
      if (!fid) return;
      const target = document.getElementById(fid);
      if (!target) return; // broken for= handled elsewhere
      const labelable = target.matches(
        "input, select, textarea, button, meter, progress, output"
      );
      if (!labelable) {
        out.push({
          ruleId: "custom-label-orphaned",
          wcag: "3.3.2",
          description: `\`<label for>\` targets a non-labelable element \`#${fid.slice(0, 60)}\` (WAVE label_orphaned alert).`,
          severity: "moderate",
          selector: "label[for]",
          html: lab.outerHTML.slice(0, 240),
          issueStatus: "needs_review",
        });
      }
    });

    // Radio groups by name without fieldset/legend or role=group/radiogroup with name
    const radioNames = new Map<string, Element[]>();
    document.querySelectorAll('input[type="radio"][name]').forEach((r) => {
      if (inConsent(r) || !visible(r)) return;
      const n = (r.getAttribute("name") || "").trim();
      if (!n) return;
      const arr = radioNames.get(n) ?? [];
      arr.push(r);
      radioNames.set(n, arr);
    });
    for (const [name, radios] of radioNames) {
      if (radios.length < 2) continue;
      const grouped = radios.every((r) => {
        const fs = r.closest("fieldset");
        if (fs && fs.querySelector("legend") && textOf(fs.querySelector("legend"))) return true;
        const group = r.closest("[role='group'], [role='radiogroup']");
        if (group) {
          const gName =
            (group.getAttribute("aria-label") || "").trim() ||
            (group.getAttribute("aria-labelledby")
              ? (group.getAttribute("aria-labelledby") || "")
                  .split(/\s+/)
                  .map((id) => textOf(document.getElementById(id)))
                  .join(" ")
                  .trim()
              : "");
          if (gName) return true;
        }
        return false;
      });
      if (!grouped) {
        out.push({
          ruleId: "custom-radio-group-no-fieldset",
          wcag: "1.3.1",
          description: `Radio group \`name="${name.slice(0, 60)}"\` (${radios.length} options) lacks a \`fieldset\`+\`legend\` or named \`role=radiogroup\` (WAVE fieldset_missing).`,
          severity: "moderate",
          selector: 'input[type="radio"]',
          html: radios[0].outerHTML.slice(0, 240),
          issueStatus: "needs_review",
        });
      }
      if (out.filter((f) => f.ruleId === "custom-radio-group-no-fieldset").length >= 25) break;
    }

    // Checkbox clusters that look like a group (same name attr rarely used; look for 3+ checkboxes in one parent without fieldset)
    document.querySelectorAll("form, fieldset, div, section, li").forEach((host, idx) => {
      if (idx > 120) return;
      if (host.tagName === "FIELDSET" && host.querySelector("legend")) return;
      if (inConsent(host)) return;
      const boxes = Array.from(host.querySelectorAll(':scope > input[type="checkbox"], :scope > label > input[type="checkbox"]'));
      // Also direct children wrappers
      if (boxes.length < 3) {
        const nested = Array.from(host.children).flatMap((ch) =>
          Array.from(ch.querySelectorAll(':scope > input[type="checkbox"], input[type="checkbox"]')).slice(0, 1)
        );
        if (nested.length < 3) return;
      }
      const count = Math.max(
        boxes.length,
        Array.from(host.querySelectorAll('input[type="checkbox"]')).filter((c) => c.parentElement === host || c.parentElement?.parentElement === host).length
      );
      if (count < 3) return;
      if (host.closest("fieldset")?.querySelector("legend")) return;
      if (host.getAttribute("role") === "group" && host.getAttribute("aria-label")?.trim()) return;
      // Only flag once per host
      out.push({
        ruleId: "custom-checkbox-group-no-fieldset",
        wcag: "1.3.1",
        description:
          "Cluster of checkboxes without a fieldset/legend or named group — confirm related options are programmatically grouped (alert).",
        severity: "minor",
        selector: host.tagName.toLowerCase(),
        html: host.outerHTML.slice(0, 280),
        issueStatus: "needs_review",
      });
    });

    // Select without associated label (stricter than title/placeholder)
    document.querySelectorAll("select").forEach((sel, idx) => {
      if (idx > 100) return;
      if (inConsent(sel) || !visible(sel)) return;
      const id = sel.getAttribute("id");
      const hasFor = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
      const wrap = sel.closest("label");
      const aria =
        (sel.getAttribute("aria-label") || "").trim() ||
        (sel.getAttribute("aria-labelledby") || "").trim();
      if (!hasFor && !wrap && !aria) {
        const titleOnly = (sel.getAttribute("title") || "").trim();
        out.push({
          ruleId: titleOnly ? "custom-select-title-only" : "custom-select-missing-label",
          wcag: "3.3.2",
          description: titleOnly
            ? "`<select>` uses `title` without a `<label>` (WAVE select_missing_label / label_title)."
            : "`<select>` has no associated `<label>` or ARIA name (WAVE select_missing_label).",
          severity: "serious",
          selector: "select",
          html: sel.outerHTML.slice(0, 260),
          issueStatus: titleOnly ? "needs_review" : "warning",
        });
      }
    });

    return out;
  }, CONSENT_BANNER_CSS_SELECTORS);
}
