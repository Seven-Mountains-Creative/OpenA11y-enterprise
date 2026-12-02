import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import { mapAxeRuleToWcag } from "../axe-mapping.js";
import type { CustomFinding } from "./types.js";

const MAX_TRIGGERS = 8;
const LIGHT_AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/**
 * Open first few disclosures / menus / dialogs, re-scan revealed DOM with axe + light heuristics,
 * and smoke-test Escape / Tab inside opened widgets. INTERNAL_DEEP only.
 */
export async function runInteractionRescanPack(page: Page): Promise<CustomFinding[]> {
  const out: CustomFinding[] = [];
  const pageUrl = page.url();

  type Trigger = { index: number; kind: string; label: string };
  const triggers = await page
    .evaluate(
      (max) => {
        const sel = [
          "details:not([open]) > summary",
          '[aria-haspopup="dialog"]',
          '[aria-haspopup="menu"]',
          '[aria-haspopup="true"]',
          '[aria-haspopup="listbox"]',
          'button[aria-expanded="false"]',
          '[role="button"][aria-expanded="false"]',
          '[role="menuitem"][aria-haspopup]',
          'a[aria-expanded="false"]',
        ].join(", ");
        const nodes = Array.from(document.querySelectorAll(sel));
        const out: Trigger[] = [];
        const seen = new Set<Element>();
        for (const el of nodes) {
          if (out.length >= max) break;
          const target =
            el.tagName === "SUMMARY" ? el : (el as HTMLElement);
          if (seen.has(target)) continue;
          const st = getComputedStyle(target);
          if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) {
            continue;
          }
          const r = (target as HTMLElement).getBoundingClientRect?.();
          if (!r || r.width < 2 || r.height < 2) continue;
          seen.add(target);
          const label =
            (target.getAttribute("aria-label") ||
              target.textContent ||
              target.getAttribute("title") ||
              target.tagName
            )
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 80);
          const kind = target.tagName === "SUMMARY" ? "disclosure" : target.getAttribute("aria-haspopup") || "expandable";
          out.push({ index: out.length, kind, label: label || kind });
          (target as HTMLElement).setAttribute("data-wcag-irescan", String(out.length - 1));
        }
        return out;
      },
      MAX_TRIGGERS
    )
    .catch(() => [] as Trigger[]);

  let opened = 0;
  for (const t of triggers) {
    const loc = page.locator(`[data-wcag-irescan="${t.index}"]`).first();
    try {
      if ((await loc.count()) === 0) continue;
      await loc.click({ timeout: 2_500, force: false });
      opened += 1;
      await page.waitForTimeout(180);
    } catch {
      continue;
    }

    const dialogState = await page
      .evaluate(() => {
        const dialogs = Array.from(
          document.querySelectorAll(
            '[role="dialog"], [role="alertdialog"], dialog[open], [aria-modal="true"]'
          )
        );
        const visible = dialogs.filter((el) => {
          const st = getComputedStyle(el);
          if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) {
            return false;
          }
          const r = (el as HTMLElement).getBoundingClientRect?.();
          return Boolean(r && r.width > 2 && r.height > 2);
        });
        if (!visible.length) return null;
        const d = visible[0] as HTMLElement;
        const focusables = d.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        return {
          focusableCount: focusables.length,
          labelled: Boolean(
            (d.getAttribute("aria-label") || "").trim() ||
              (d.getAttribute("aria-labelledby") || "").trim() ||
              d.querySelector("h1, h2, h3, [role='heading']")
          ),
        };
      })
      .catch(() => null);

    if (dialogState) {
      if (dialogState.focusableCount === 0) {
        out.push({
          ruleId: "custom-interaction-dialog-no-focusables",
          wcag: "2.1.2",
          description: `After opening “${t.label}” (${t.kind}), a visible dialog had 0 focusable controls.`,
          severity: "serious",
          issueStatus: "warning",
        });
      }
      if (!dialogState.labelled) {
        out.push({
          ruleId: "custom-interaction-dialog-missing-name",
          wcag: "4.1.2",
          description: `After opening “${t.label}” (${t.kind}), a visible dialog lacked an accessible name (aria-label / labelledby / heading).`,
          severity: "moderate",
          issueStatus: "needs_review",
        });
      }

      // Escape smoke
      try {
        await page.keyboard.press("Escape");
        await page.waitForTimeout(120);
        const stillOpen = await page.evaluate(() => {
          return Array.from(
            document.querySelectorAll(
              '[role="dialog"], [role="alertdialog"], dialog[open], [aria-modal="true"]'
            )
          ).some((el) => {
            const st = getComputedStyle(el);
            if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) {
              return false;
            }
            const r = (el as HTMLElement).getBoundingClientRect?.();
            return Boolean(r && r.width > 2 && r.height > 2);
          });
        });
        if (stillOpen) {
          out.push({
            ruleId: "custom-interaction-escape-did-not-close",
            wcag: "2.1.1",
            description: `Escape did not dismiss the dialog opened via “${t.label}” — verify keyboard dismiss / close control.`,
            severity: "moderate",
            issueStatus: "needs_review",
          });
        }
      } catch {
        /* optional */
      }
    }
  }

  // Light heuristics on whatever is currently revealed (expanded regions / open dialogs)
  const revealed = await page
    .evaluate((cmpSel) => {
      const inConsent = (el: Element) => {
        try {
          return Boolean(el.closest(cmpSel));
        } catch {
          return false;
        }
      };
      const roots = Array.from(
        document.querySelectorAll(
          '[role="dialog"], [role="alertdialog"], dialog[open], [aria-modal="true"], [aria-expanded="true"], details[open]'
        )
      );
      const emptyNames: Array<{ html: string; tag: string }> = [];
      for (const root of roots.slice(0, 12)) {
        if (inConsent(root)) continue;
        root.querySelectorAll("a[href], button, [role='button']").forEach((el, idx) => {
          if (idx > 40 || inConsent(el)) return;
          const name =
            (el.getAttribute("aria-label") || "").trim() ||
            (el.textContent || "").replace(/\s+/g, " ").trim() ||
            (el.getAttribute("title") || "").trim();
          if (!name) {
            emptyNames.push({
              html: el.outerHTML.slice(0, 220),
              tag: el.tagName.toLowerCase(),
            });
          }
        });
      }
      return { emptyNames, rootCount: roots.length };
    }, CONSENT_BANNER_CSS_SELECTORS)
    .catch(() => ({ emptyNames: [] as Array<{ html: string; tag: string }>, rootCount: 0 }));

  for (const e of revealed.emptyNames.slice(0, 15)) {
    out.push({
      ruleId: "custom-interaction-revealed-empty-name",
      wcag: "4.1.2",
      description: `Revealed interactive \`<${e.tag}>\` inside an open dialog/disclosure lacks an accessible name.`,
      severity: "serious",
      html: e.html,
      issueStatus: "warning",
    });
  }

  // Re-run axe on post-interaction DOM (catches issues only visible when expanded)
  try {
    const axe = await new AxeBuilder({ page }).withTags(LIGHT_AXE_TAGS).analyze();
    let n = 0;
    for (const v of axe.violations) {
      for (const node of v.nodes) {
        if (n >= 40) break;
        n += 1;
        out.push({
          ruleId: `custom-interaction-axe-${v.id}`,
          wcag: mapAxeRuleToWcag(v.id) ?? "4.1.2",
          description: `Post-interaction axe (${v.id}): ${v.help}`,
          severity:
            v.impact === "critical" || v.impact === "serious"
              ? (v.impact as "critical" | "serious")
              : "moderate",
          selector: node.target.join(" >> "),
          html: node.html?.slice(0, 280),
          issueStatus: "warning",
        });
      }
    }
  } catch {
    /* axe optional after interactions */
  }

  try {
    await page.evaluate(() => {
      document.querySelectorAll("[data-wcag-irescan]").forEach((el) => {
        el.removeAttribute("data-wcag-irescan");
      });
    });
  } catch {
    /* ignore */
  }

  if (opened > 0) {
    out.push({
      ruleId: "custom-interaction-rescan-summary",
      wcag: "4.1.2",
      description: `Interaction re-scan opened ${opened} disclosure/menu/dialog trigger(s) and re-ran axe + name heuristics on revealed DOM (${pageUrl}).`,
      severity: "minor",
      issueStatus: "needs_review",
      scanSource: "custom",
    });
  }

  return out;
}
