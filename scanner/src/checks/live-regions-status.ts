import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import type { CustomFinding } from "./types.js";

/**
 * Live region / status detectors: empty aria-live, role=alert misuse, unnamed progressbars.
 */
export async function runLiveRegionsStatusChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate((cmpSel) => {
    const out: CustomFinding[] = [];
    const inConsent = (el: Element) => {
      try {
        return Boolean(el.closest(cmpSel));
      } catch {
        return false;
      }
    };
    const textLen = (el: Element) => (el.textContent || "").replace(/\s+/g, " ").trim().length;
    const resolvesIds = (ids: string | null) => {
      if (!ids?.trim()) return false;
      return ids
        .trim()
        .split(/\s+/)
        .some((id) => Boolean(document.getElementById(id)));
    };

    document
      .querySelectorAll(
        "[aria-live], [role='alert'], [role='status'], [role='log'], [role='timer'], [role='marquee']"
      )
      .forEach((el, idx) => {
        if (idx > 80) return;
        if (inConsent(el)) return;
        const ariaLive = el.getAttribute("aria-live");
        const role = el.getAttribute("role");
        const hasVisibleChildren = Array.from(el.children).some((c) => {
          const st = getComputedStyle(c);
          if (st.display === "none" || st.visibility === "hidden") return false;
          const r = (c as HTMLElement).getBoundingClientRect?.();
          return Boolean(r && r.width > 0.5 && r.height > 0.5);
        });
        const live = (ariaLive || "").toLowerCase();
        const r = (role || "").toLowerCase();
        const isLive =
          (live && live !== "off") ||
          r === "alert" ||
          r === "status" ||
          r === "log" ||
          r === "timer" ||
          r === "marquee";
        if (isLive && textLen(el) === 0 && !hasVisibleChildren) {
          out.push({
            ruleId: "custom-aria-live-empty",
            wcag: "4.1.3",
            description:
              "Live region / status container is empty (no text or visible children) — verify status messages are announced when they appear.",
            severity: "moderate",
            selector: ariaLive ? "[aria-live]" : `[role='${role}']`,
            html: (el as HTMLElement).outerHTML.slice(0, 260),
            issueStatus: "needs_review",
          });
        }

        if (r === "alert") {
          const t = textLen(el);
          const inDialog = Boolean(el.closest("[role='dialog'], [role='alertdialog'], dialog"));
          if (t === 0 || (!inDialog && t > 280 && live !== "assertive")) {
            out.push({
              ruleId: "custom-role-alert-misuse",
              wcag: "4.1.3",
              description:
                "`role=\"alert\"` misuse heuristic: empty alert or long static banner copy — prefer `status` / polite live regions for non-urgent content.",
              severity: "moderate",
              selector: "[role='alert']",
              html: (el as HTMLElement).outerHTML.slice(0, 260),
              issueStatus: "needs_review",
            });
          }
        }
      });

    document.querySelectorAll("progress, [role='progressbar']").forEach((el, idx) => {
      if (idx > 40) return;
      if (inConsent(el)) return;
      const role = el.getAttribute("role");
      const tag = el.tagName.toLowerCase();
      const isBar = (role || "").toLowerCase() === "progressbar" || tag === "progress";
      if (!isBar) return;
      if ((el.getAttribute("aria-label") || "").trim()) return;
      const lb = el.getAttribute("aria-labelledby");
      if ((lb || "").trim() && resolvesIds(lb)) return;
      if ((el.getAttribute("title") || "").trim()) return;
      if (textLen(el) > 0) return;
      out.push({
        ruleId: "custom-progressbar-missing-name",
        wcag: "4.1.2",
        description: "Progress indicator lacks an accessible name (aria-label / labelledby / title / text).",
        severity: "moderate",
        selector: tag === "progress" ? "progress" : "[role='progressbar']",
        html: (el as HTMLElement).outerHTML.slice(0, 260),
        issueStatus: "needs_review",
      });
    });

    // 4.1.3: visible validation / success copy that is not in a live region
    document
      .querySelectorAll(
        ".error, .errors, .form-error, .field-error, .validation-error, .success, .form-success, [class*='form-error' i], [class*='field-error' i]"
      )
      .forEach((el, idx) => {
        if (idx > 40) return;
        if (inConsent(el)) return;
        if (textLen(el) < 3) return;
        const role = (el.getAttribute("role") || "").toLowerCase();
        const live = (el.getAttribute("aria-live") || "").toLowerCase();
        const inLive = Boolean(
          (live && live !== "off") ||
            role === "alert" ||
            role === "status" ||
            el.closest("[aria-live]:not([aria-live='off']), [role='alert'], [role='status']")
        );
        if (inLive) return;
        const st = getComputedStyle(el);
        if (st.display === "none" || st.visibility === "hidden") return;
        out.push({
          ruleId: "custom-status-message-not-in-live-region",
          wcag: "4.1.3",
          description:
            "Visible error/success message is not in a live region / status role — screen readers may not announce it without a focus move (4.1.3).",
          severity: "moderate",
          html: (el as HTMLElement).outerHTML.slice(0, 260),
          issueStatus: "needs_review",
        });
      });

    return out;
  }, CONSENT_BANNER_CSS_SELECTORS);
}
