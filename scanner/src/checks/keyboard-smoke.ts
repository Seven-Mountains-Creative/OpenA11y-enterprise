import type { Page } from "playwright";
import {
  analyzeKeyboardSmokeSamples,
  type FocusStopSample,
} from "./deep-audit-helpers.js";
import type { CustomFinding } from "./types.js";

const TAB_LIMIT = 24;

/**
 * Playwright keyboard smoke: Tab from the document and look for focus movement /
 * visible indicators / modal trap suspicion. Complements DOM-only keyboard-access.
 */
export async function runKeyboardSmokeChecks(page: Page): Promise<CustomFinding[]> {
  const out: CustomFinding[] = [];

  try {
    await page.evaluate(() => {
      const ae = document.activeElement as HTMLElement | null;
      if (ae && typeof ae.blur === "function") ae.blur();
      const body = document.body;
      if (body) {
        if (!body.hasAttribute("tabindex")) body.setAttribute("data-wcag-tmp-tabindex", "1");
        body.setAttribute("tabindex", "-1");
        body.focus({ preventScroll: true });
      }
    });
  } catch {
    return out;
  }

  const modalPresent = await page
    .evaluate(() => {
      const dialogs = Array.from(
        document.querySelectorAll(
          '[role="dialog"], [role="alertdialog"], dialog[open], [aria-modal="true"]'
        )
      );
      return dialogs.some((el) => {
        const st = getComputedStyle(el);
        if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) {
          return false;
        }
        const r = (el as HTMLElement).getBoundingClientRect?.();
        return Boolean(r && r.width > 2 && r.height > 2);
      });
    })
    .catch(() => false);

  const samples: FocusStopSample[] = [];

  for (let i = 0; i < TAB_LIMIT; i++) {
    try {
      await page.keyboard.press("Tab");
    } catch {
      break;
    }
    const sample = await page
      .evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body || el === document.documentElement) {
          return null;
        }
        const st = getComputedStyle(el);
        const outlineW = Number.parseFloat(st.outlineWidth || "0") || 0;
        const outlineStyle = (st.outlineStyle || "").toLowerCase();
        const hasOutline = outlineStyle !== "none" && outlineW > 0;
        const hasRing =
          (st.boxShadow && st.boxShadow !== "none") ||
          (Number.parseFloat(st.borderTopWidth || "0") > 0 &&
            st.borderTopStyle !== "none" &&
            (el.matches(":focus-visible") || el.matches(":focus")));
        const hasVisibleFocusIndicator = hasOutline || Boolean(hasRing);
        const insideModal = Boolean(
          el.closest(
            '[role="dialog"], [role="alertdialog"], dialog[open], [aria-modal="true"]'
          )
        );
        const tag = el.tagName.toLowerCase();
        const id = el.id ? `#${el.id}` : "";
        const name = el.getAttribute("name") || "";
        const href = el.getAttribute("href") || "";
        const identity = `${tag}${id}|${name}|${href}|${el.className?.toString?.().slice(0, 40) ?? ""}`;
        return {
          identity,
          tag,
          hasVisibleFocusIndicator,
          insideModal,
        };
      })
      .catch(() => null);

    if (!sample) continue;
    samples.push(sample);
  }

  try {
    await page.evaluate(() => {
      const body = document.body;
      if (body?.getAttribute("data-wcag-tmp-tabindex") === "1") {
        body.removeAttribute("tabindex");
        body.removeAttribute("data-wcag-tmp-tabindex");
      }
    });
  } catch {
    /* ignore */
  }

  const analysis = analyzeKeyboardSmokeSamples(samples, { modalPresent });

  if (analysis.zeroTabStops) {
    out.push({
      ruleId: "custom-keyboard-no-tab-stops",
      wcag: "2.1.1",
      description:
        "Keyboard smoke: Tab from the page body reached 0 focusable controls (heuristic). Verify keyboard access for interactive content.",
      severity: "serious",
      issueStatus: "warning",
      reproductionSteps: [
        `Open ${page.url()}`,
        "Click the page background, then press Tab repeatedly.",
        "Confirm focus moves to interactive controls.",
      ],
    });
  } else if (analysis.noVisibleFocus) {
    out.push({
      ruleId: "custom-keyboard-focus-not-visible",
      wcag: "2.4.7",
      description: `Keyboard smoke: ${analysis.tabStopCount} tab stop(s) found but none showed a visible focus indicator (outline/ring heuristic).`,
      severity: "serious",
      issueStatus: "warning",
      reproductionSteps: [
        `Open ${page.url()}`,
        "Press Tab and confirm a visible focus indicator on each control.",
      ],
    });
  }

  if (analysis.modalNoFocusables) {
    out.push({
      ruleId: "custom-keyboard-modal-no-focusables",
      wcag: "2.1.2",
      description:
        "Keyboard smoke: a visible dialog/modal was detected but Tab never landed inside it — focus may be trapped outside or the modal may lack focusable content.",
      severity: "serious",
      issueStatus: "warning",
    });
  } else if (analysis.focusTrapSuspicion) {
    out.push({
      ruleId: "custom-keyboard-focus-trap-suspicion",
      wcag: "2.1.2",
      description:
        "Keyboard smoke: focus appeared stuck on a single control while a dialog/modal was present (possible focus trap or single-tab-stop trap). Confirm Escape/close and cycling within the dialog.",
      severity: "moderate",
      issueStatus: "needs_review",
    });
  }

  // Escape smoke when a modal was already present on load
  if (modalPresent) {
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
          ruleId: "custom-keyboard-escape-modal-still-open",
          wcag: "2.1.1",
          description:
            "Keyboard smoke: Escape did not dismiss a visible dialog/modal already open on the page — verify dismiss/close keyboard path.",
          severity: "moderate",
          issueStatus: "needs_review",
        });
      }
    } catch {
      /* optional */
    }
  }

  return out;
}
