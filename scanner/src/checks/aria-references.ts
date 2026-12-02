import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import type { CustomFinding } from "./types.js";

/** Known ARIA token attributes with constrained values (subset). */
const ARIA_TOKEN_VALUES: Record<string, string[]> = {
  "aria-checked": ["true", "false", "mixed"],
  "aria-pressed": ["true", "false", "mixed"],
  "aria-expanded": ["true", "false"],
  "aria-selected": ["true", "false"],
  "aria-grabbed": ["true", "false"],
  "aria-busy": ["true", "false"],
  "aria-disabled": ["true", "false"],
  "aria-hidden": ["true", "false"],
  "aria-invalid": ["true", "false", "grammar", "spelling"],
  "aria-haspopup": ["true", "false", "menu", "listbox", "tree", "grid", "dialog"],
  "aria-orientation": ["horizontal", "vertical"],
  "aria-relevant": ["additions", "removals", "text", "all", "additions text"],
  "aria-atomic": ["true", "false"],
  "aria-modal": ["true", "false"],
  "aria-multiline": ["true", "false"],
  "aria-multiselectable": ["true", "false"],
  "aria-readonly": ["true", "false"],
  "aria-required": ["true", "false"],
  "aria-current": ["page", "step", "location", "date", "time", "true", "false"],
  "aria-autocomplete": ["inline", "list", "both", "none"],
  "aria-live": ["off", "polite", "assertive"],
};

/**
 * Broken ARIA idrefs + invalid ARIA token values + aria-hidden on the focusable element itself.
 */
export async function runAriaReferenceChecks(page: Page): Promise<CustomFinding[]> {
  const tokenJson = JSON.stringify(ARIA_TOKEN_VALUES);
  return page.evaluate(
    ({ cmpSel, tokenJson: tj }) => {
      const tokens = JSON.parse(tj) as Record<string, string[]>;
      const out: CustomFinding[] = [];
      const inConsent = (el: Element) => {
        try {
          return Boolean(el.closest(cmpSel));
        } catch {
          return false;
        }
      };

      const idRefAttrs = [
        "aria-labelledby",
        "aria-describedby",
        "aria-controls",
        "aria-owns",
        "aria-activedescendant",
        "aria-details",
        "aria-errormessage",
        "aria-flowto",
      ];

      document.querySelectorAll(idRefAttrs.map((a) => `[${a}]`).join(",")).forEach((el, idx) => {
        if (idx > 400) return;
        if (inConsent(el)) return;
        for (const attr of idRefAttrs) {
          const raw = el.getAttribute(attr);
          if (!raw?.trim()) continue;
          const ids = raw.split(/\s+/).filter(Boolean);
          const missing = ids.filter((id) => !document.getElementById(id));
          if (missing.length) {
            out.push({
              ruleId: "custom-aria-reference-broken",
              wcag: "4.1.2",
              description: `\`${attr}\` references missing id(s): ${missing
                .slice(0, 4)
                .map((m) => `"${m.slice(0, 40)}"`)
                .join(", ")} (WAVE aria_reference_broken).`,
              severity: "serious",
              selector: `[${attr}]`,
              html: el.outerHTML.slice(0, 280),
            });
          }
        }
      });

      // Invalid token values
      for (const [attr, allowed] of Object.entries(tokens)) {
        document.querySelectorAll(`[${attr}]`).forEach((el, idx) => {
          if (idx > 120) return;
          if (inConsent(el)) return;
          const v = (el.getAttribute(attr) || "").trim().toLowerCase();
          if (!v) {
            out.push({
              ruleId: "custom-aria-attribute-empty",
              wcag: "4.1.2",
              description: `\`${attr}\` is present but empty.`,
              severity: "moderate",
              selector: `[${attr}]`,
              html: el.outerHTML.slice(0, 240),
            });
            return;
          }
          // aria-relevant can be space-separated tokens
          if (attr === "aria-relevant") {
            const parts = v.split(/\s+/);
            const ok = parts.every((p) =>
              ["additions", "removals", "text", "all"].includes(p)
            );
            if (!ok) {
              out.push({
                ruleId: "custom-aria-attribute-invalid",
                wcag: "4.1.2",
                description: `Invalid \`${attr}="${v.slice(0, 40)}"\` — expected additions/removals/text/all.`,
                severity: "moderate",
                selector: `[${attr}]`,
                html: el.outerHTML.slice(0, 240),
              });
            }
            return;
          }
          if (!allowed.includes(v)) {
            out.push({
              ruleId: "custom-aria-attribute-invalid",
              wcag: "4.1.2",
              description: `Invalid \`${attr}="${v.slice(0, 40)}"\` — allowed: ${allowed.join("|")}.`,
              severity: "moderate",
              selector: `[${attr}]`,
              html: el.outerHTML.slice(0, 240),
            });
          }
        });
      }

      // Focusable element itself marked aria-hidden
      document.querySelectorAll('[aria-hidden="true"]').forEach((el, idx) => {
        if (idx > 200) return;
        if (inConsent(el)) return;
        if (!(el instanceof HTMLElement)) return;
        const tab = el.getAttribute("tabindex");
        const n = tab === null ? NaN : parseInt(tab, 10);
        const selfFocusable =
          el.matches("a[href], button, input, select, textarea, summary") ||
          (Number.isFinite(n) && n >= 0);
        if (!selfFocusable) return;
        if (tab === "-1") return;
        out.push({
          ruleId: "custom-aria-hidden-on-focusable",
          wcag: "4.1.2",
          description:
            "Focusable element has `aria-hidden=\"true\"` on itself — AT may ignore a control users can focus.",
          severity: "serious",
          selector: "[aria-hidden='true']",
          html: el.outerHTML.slice(0, 280),
        });
      });

      // role=menu without menuitem children (WAVE aria_menu_broken-ish)
      document.querySelectorAll('[role="menu"], [role="menubar"]').forEach((menu, idx) => {
        if (idx > 40) return;
        if (inConsent(menu)) return;
        const items = menu.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"]');
        if (items.length === 0) {
          out.push({
            ruleId: "custom-aria-menu-no-items",
            wcag: "4.1.2",
            description: "`role=menu|menubar` without `menuitem*` children (WAVE aria_menu_broken heuristic).",
            severity: "moderate",
            selector: "[role='menu']",
            html: menu.outerHTML.slice(0, 260),
            issueStatus: "needs_review",
          });
        }
      });

      return out;
    },
    { cmpSel: CONSENT_BANNER_CSS_SELECTORS, tokenJson }
  );
}
