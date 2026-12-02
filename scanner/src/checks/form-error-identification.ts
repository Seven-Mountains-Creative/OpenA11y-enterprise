import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import { requiredFieldLacksErrorAssociation } from "./deep-audit-helpers.js";
import type { CustomFinding } from "./types.js";

/**
 * Error identification (3.3.1): detect required fields without error-association patterns,
 * and safely submit empty same-origin demo forms when clearly inert (method get / # action).
 */
export async function runFormErrorIdentificationChecks(page: Page): Promise<CustomFinding[]> {
  const out: CustomFinding[] = [];
  const pageUrl = page.url();

  const staticFindings = await page
    .evaluate((cmpSel) => {
      const out: CustomFinding[] = [];
      const inConsent = (el: Element) => {
        try {
          return Boolean(el.closest(cmpSel));
        } catch {
          return false;
        }
      };
      const resolves = (ids: string | null) => {
        if (!ids?.trim()) return false;
        return ids
          .trim()
          .split(/\s+/)
          .some((id) => Boolean(document.getElementById(id)));
      };

      document
        .querySelectorAll(
          "input[required], select[required], textarea[required], input[aria-required='true'], select[aria-required='true'], textarea[aria-required='true']"
        )
        .forEach((el, idx) => {
          if (idx > 80) return;
          if (inConsent(el)) return;
          const st = getComputedStyle(el);
          if (st.display === "none" || st.visibility === "hidden") return;
          const required = el.hasAttribute("required");
          const hasAriaRequired = (el.getAttribute("aria-required") || "").toLowerCase() === "true";
          if (!required && !hasAriaRequired) return;
          const ariaInvalid = el.getAttribute("aria-invalid");
          const ariaDescribedby = el.getAttribute("aria-describedby");
          const ariaErrormessage = el.getAttribute("aria-errormessage");
          const describedbyResolves = resolves(ariaDescribedby);
          const errormessageResolves = resolves(ariaErrormessage);
          // Keep if already invalid WITH a resolvable message
          if (
            (ariaInvalid === "true" || ariaInvalid === "grammar" || ariaInvalid === "spelling") &&
            ((ariaDescribedby && describedbyResolves) || (ariaErrormessage && errormessageResolves))
          ) {
            return;
          }
          const hasAssociationHook =
            Boolean(ariaDescribedby) || Boolean(ariaErrormessage) || ariaInvalid === "true";
          if (!hasAssociationHook) {
            out.push({
              ruleId: "custom-required-no-error-association",
              wcag: "3.3.1",
              description:
                "Required field has no `aria-invalid` / `aria-describedby` / `aria-errormessage` association pattern for error identification (heuristic — verify after failed submit).",
              severity: "moderate",
              selector: el.tagName.toLowerCase(),
              html: (el as HTMLElement).outerHTML.slice(0, 260),
              issueStatus: "needs_review",
            });
          }
        });

      return out;
    }, CONSENT_BANNER_CSS_SELECTORS)
    .catch(() => [] as CustomFinding[]);

  out.push(...staticFindings);

  // Safe empty-submit probe: only same-origin forms that look non-destructive
  const probe = await page
    .evaluate(() => {
      const forms = Array.from(document.querySelectorAll("form")).slice(0, 6);
      for (const form of forms) {
        const method = (form.getAttribute("method") || "get").toLowerCase();
        const action = (form.getAttribute("action") || "").trim();
        const hasPassword = Boolean(form.querySelector("input[type='password']"));
        const hasFile = Boolean(form.querySelector("input[type='file']"));
        const hasPayment = Boolean(
          form.querySelector(
            "input[name*='card' i], input[autocomplete='cc-number'], input[name*='cvv' i]"
          )
        );
        if (hasPassword || hasFile || hasPayment) continue;
        if (method === "post" && action && !/^#|^javascript:/i.test(action)) {
          // Skip real POSTs to remote endpoints
          try {
            if (action && !action.startsWith("?") && action !== ".") {
              const u = new URL(action, location.href);
              if (u.origin === location.origin && !/contact|demo|search|filter|sort/i.test(u.pathname + u.search)) {
                continue;
              }
            }
          } catch {
            continue;
          }
        }
        // Prefer GET / hash / empty action search-ish forms
        const safe =
          method === "get" ||
          !action ||
          action === "#" ||
          action.startsWith("#") ||
          action.startsWith("?") ||
          /search|filter|demo|example/i.test(action);
        if (!safe && method === "post") continue;

        const required = form.querySelectorAll(
          "input[required], select[required], textarea[required], input[aria-required='true']"
        );
        if (required.length === 0) continue;

        form.setAttribute("data-wcag-error-probe", "1");
        return {
          marked: true,
          requiredCount: required.length,
          method,
          action: action.slice(0, 80),
        };
      }
      return { marked: false, requiredCount: 0, method: "", action: "" };
    })
    .catch(() => ({ marked: false, requiredCount: 0, method: "", action: "" }));

  if (probe.marked) {
    try {
      const beforeUrl = page.url();
      await page.locator("form[data-wcag-error-probe='1']").evaluate((form) => {
        const f = form as HTMLFormElement;
        // Prevent navigation where possible
        const handler = (e: Event) => {
          e.preventDefault();
          e.stopPropagation();
        };
        f.addEventListener("submit", handler, { once: true, capture: true });
        if (typeof f.requestSubmit === "function") f.requestSubmit();
        else f.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      });
      await page.waitForTimeout(250);

      const after = await page.evaluate(() => {
        const form = document.querySelector("form[data-wcag-error-probe='1']");
        if (!form) return { invalidMarked: 0, errorTextNodes: 0, ariaInvalid: 0 };
        const invalidMarked = form.querySelectorAll(":invalid").length;
        const ariaInvalid = form.querySelectorAll('[aria-invalid="true"]').length;
        const errorTextNodes = Array.from(
          form.querySelectorAll("[role='alert'], .error, .invalid-feedback, .field-error, [id*='error' i]")
        ).filter((el) => ((el.textContent || "").trim().length > 0)).length;
        return { invalidMarked, errorTextNodes, ariaInvalid };
      });

      if (
        after.invalidMarked > 0 &&
        after.ariaInvalid === 0 &&
        after.errorTextNodes === 0
      ) {
        out.push({
          ruleId: "custom-form-submit-no-accessible-errors",
          wcag: "3.3.1",
          description: `Empty required form submit (${probe.method || "get"} action="${probe.action}") showed :invalid controls but no aria-invalid / alert / error-text association (${pageUrl}).`,
          severity: "serious",
          issueStatus: "needs_review",
        });
      }

      if (page.url() !== beforeUrl) {
        // Unexpected navigation — go back
        await page.goBack({ waitUntil: "domcontentloaded" }).catch(() => {});
      }
    } catch {
      /* probe optional */
    } finally {
      await page
        .evaluate(() => {
          document.querySelectorAll("[data-wcag-error-probe]").forEach((el) => {
            el.removeAttribute("data-wcag-error-probe");
          });
        })
        .catch(() => {});
    }
  }

  // Keep import used for tests / tree
  void requiredFieldLacksErrorAssociation;

  return out;
}
