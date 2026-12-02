import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import type { CustomFinding } from "./types.js";
import {
  cssSuggestsOrientationLock,
  isSingleCharacterShortcut,
  looksLikeOrientationLockMessage,
  looksLikePathGestureHandler,
  looksLikeStatusChromeClass,
  missingInputPurpose,
  scriptSuggestsMotionActuation,
  titleLooksLikeHoverContent,
  visibleLabelInAccessibleName,
} from "./wcag21-gap-helpers.js";

/**
 * WCAG 2.1 A/AA gap heuristics (INTERNAL_DEEP). Complements axe where automation
 * is partial: input purpose, orientation lock, character-key shortcuts, label-in-name,
 * hover/focus content, status chrome, motion actuation, path gestures.
 */
export async function runWcag21GapDetectors(page: Page): Promise<CustomFinding[]> {
  const snap = await page.evaluate((cmpSel) => {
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
    const textOf = (el: Element | null): string =>
      el ? (el.textContent || "").replace(/\s+/g, " ").trim() : "";

    function labelledByText(el: Element): string {
      const ids = (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean);
      return ids
        .map((id) => textOf(document.getElementById(id)))
        .filter(Boolean)
        .join(" ")
        .trim();
    }

    function explicitLabelText(el: Element): string {
      if (el.closest("label")) return textOf(el.closest("label"));
      const id = el.getAttribute("id");
      if (!id) return "";
      try {
        const lab = document.querySelector(`label[for="${CSS.escape(id)}"]`);
        return textOf(lab);
      } catch {
        return "";
      }
    }

    const inputs: Array<{
      name: string;
      id: string;
      type: string;
      placeholder: string;
      label: string;
      autocomplete: string;
      html: string;
    }> = [];
    document.querySelectorAll("input, select, textarea").forEach((el, idx) => {
      if (idx > 200) return;
      if (inConsent(el) || !visible(el)) return;
      const tag = el.tagName.toLowerCase();
      const type =
        tag === "input" ? ((el.getAttribute("type") || "text").toLowerCase()) : tag;
      inputs.push({
        name: el.getAttribute("name") || "",
        id: el.getAttribute("id") || "",
        type,
        placeholder: el.getAttribute("placeholder") || "",
        label: explicitLabelText(el),
        autocomplete: el.getAttribute("autocomplete") || "",
        html: (el as HTMLElement).outerHTML.slice(0, 280),
      });
    });

    const labelInName: Array<{ html: string; visible: string; name: string; tag: string }> = [];
    document
      .querySelectorAll("a[href], button, [role='button'], input[type='submit'], input[type='button']")
      .forEach((el, idx) => {
        if (idx > 120) return;
        if (inConsent(el) || !visible(el)) return;
        const aria = (el.getAttribute("aria-label") || "").trim();
        if (!aria) return;
        const visibleText = textOf(el).replace(/\s+/g, " ").trim() || explicitLabelText(el);
        if (!visibleText || visibleText.length < 2) return;
        labelInName.push({
          html: (el as HTMLElement).outerHTML.slice(0, 280),
          visible: visibleText.slice(0, 120),
          name: aria.slice(0, 120),
          tag: el.tagName.toLowerCase(),
        });
      });

    const singleKeyAttrs: Array<{ attr: string; value: string; html: string }> = [];
    document
      .querySelectorAll("[accesskey], [data-hotkey], [data-key], [data-shortcut], [data-keys]")
      .forEach((el, idx) => {
        if (idx > 80) return;
        if (inConsent(el)) return;
        for (const attr of ["accesskey", "data-hotkey", "data-key", "data-shortcut", "data-keys"]) {
          const value = el.getAttribute(attr);
          if (value) {
            singleKeyAttrs.push({
              attr,
              value,
              html: (el as HTMLElement).outerHTML.slice(0, 220),
            });
          }
        }
      });

    const orientationMessages: Array<{ html: string; text: string }> = [];
    const orientCandidates = document.querySelectorAll(
      "[class*='orient' i], [class*='rotate' i], [id*='orient' i], [id*='rotate' i], dialog, [role='alertdialog'], [role='alert']"
    );
    orientCandidates.forEach((el, idx) => {
      if (idx > 60 || orientationMessages.length >= 12) return;
      if (inConsent(el) || !visible(el)) return;
      const t = textOf(el).slice(0, 160);
      if (t.length < 12 || t.length > 140) return;
      orientationMessages.push({ html: (el as HTMLElement).outerHTML.slice(0, 220), text: t });
    });
    // Also sample short body banners
    document.querySelectorAll("body > div, body > section, body > aside, main > div").forEach((el, idx) => {
      if (idx > 40 || orientationMessages.length >= 12) return;
      if (inConsent(el) || !visible(el)) return;
      const t = textOf(el).slice(0, 160);
      if (t.length < 12 || t.length > 120) return;
      if (!/rotate|landscape|portrait|orientation/i.test(t)) return;
      orientationMessages.push({ html: (el as HTMLElement).outerHTML.slice(0, 220), text: t });
    });

    const styleTexts: string[] = [];
    document.querySelectorAll("style").forEach((st, idx) => {
      if (idx > 40) return;
      styleTexts.push((st.textContent || "").slice(0, 8000));
    });

    const scriptTexts: string[] = [];
    document.querySelectorAll("script:not([src])").forEach((sc, idx) => {
      if (idx > 40) return;
      scriptTexts.push((sc.textContent || "").slice(0, 12000));
    });

    const titleHovers: Array<{ html: string; title: string; name: string }> = [];
    document.querySelectorAll("[title]").forEach((el, idx) => {
      if (idx > 80) return;
      if (inConsent(el) || !visible(el)) return;
      const title = (el.getAttribute("title") || "").trim();
      const name =
        (el.getAttribute("aria-label") || "").trim() ||
        labelledByText(el) ||
        textOf(el).slice(0, 80);
      titleHovers.push({
        html: (el as HTMLElement).outerHTML.slice(0, 240),
        title: title.slice(0, 160),
        name: name.slice(0, 120),
      });
    });

    const tooltipChrome: Array<{ html: string; className: string }> = [];
    document.querySelectorAll("[data-tooltip], [data-tip], .tooltip, .tippy-box, [role='tooltip']").forEach(
      (el, idx) => {
        if (idx > 40) return;
        if (inConsent(el)) return;
        tooltipChrome.push({
          html: (el as HTMLElement).outerHTML.slice(0, 240),
          className: (el as HTMLElement).className?.toString?.() || el.tagName,
        });
      }
    );

    const statusChrome: Array<{ html: string; className: string; hasLive: boolean }> = [];
    document
      .querySelectorAll(
        "[class*='toast' i], [class*='snackbar' i], [class*='notification' i], [class*='toaster' i], [class*='growl' i], [class*='flash-message' i], [class*='status-message' i], [class*='alert-message' i]"
      )
      .forEach((el, idx) => {
        if (idx > 40) return;
        if (inConsent(el) || !visible(el)) return;
        const className = (el as HTMLElement).className?.toString?.() || "";
        if (!className || className.length > 200) return;
        const role = (el.getAttribute("role") || "").toLowerCase();
        const live = (el.getAttribute("aria-live") || "").toLowerCase();
        const hasLive =
          Boolean(live && live !== "off") ||
          role === "status" ||
          role === "alert" ||
          role === "log" ||
          Boolean(el.closest("[aria-live]:not([aria-live='off']), [role='status'], [role='alert']"));
        statusChrome.push({
          html: (el as HTMLElement).outerHTML.slice(0, 240),
          className,
          hasLive,
        });
      });

    const hasAnyLiveRegion = Boolean(
      document.querySelector(
        "[aria-live]:not([aria-live='off']), [role='status'], [role='alert'], [role='log']"
      )
    );
    const hasAriaInvalid = Boolean(document.querySelector("[aria-invalid='true']"));

    const gestureHints: Array<{ html: string; hint: string }> = [];
    document.querySelectorAll("[ongesturestart], [ongesturechange], [ongestureend]").forEach((el, idx) => {
      if (idx > 20) return;
      gestureHints.push({
        html: (el as HTMLElement).outerHTML.slice(0, 220),
        hint: "ongesture*",
      });
    });
    document.querySelectorAll("[style*='touch-action'], [style*='touch-action']").forEach((el, idx) => {
      if (idx > 20) return;
      const style = el.getAttribute("style") || "";
      if (/touch-action\s*:\s*none/i.test(style)) {
        gestureHints.push({ html: (el as HTMLElement).outerHTML.slice(0, 220), hint: "touch-action:none" });
      }
    });

    return {
      inputs,
      labelInName,
      singleKeyAttrs,
      orientationMessages,
      styleTexts,
      scriptTexts,
      titleHovers,
      tooltipChrome,
      statusChrome,
      hasAnyLiveRegion,
      hasAriaInvalid,
      gestureHints,
    };
  }, CONSENT_BANNER_CSS_SELECTORS);

  const out: CustomFinding[] = [];

  // 1.3.5 Identify Input Purpose
  let purposeCount = 0;
  for (const field of snap.inputs) {
    if (purposeCount >= 25) break;
    if (!missingInputPurpose(field)) continue;
    purposeCount += 1;
    out.push({
      ruleId: "custom-input-purpose-missing-autocomplete",
      wcag: "1.3.5",
      description: `Personal-data field (name/id/label/type heuristic) lacks a purpose \`autocomplete\` token — add the HTML autocomplete taxonomy value (e.g. email, tel, given-name).`,
      severity: "moderate",
      selector: field.id ? `#${field.id}` : "input, select, textarea",
      html: field.html,
      issueStatus: "needs_review",
    });
  }

  // 2.5.3 Label in Name
  let linCount = 0;
  for (const row of snap.labelInName) {
    if (linCount >= 25) break;
    if (visibleLabelInAccessibleName(row.visible, row.name)) continue;
    linCount += 1;
    out.push({
      ruleId: "custom-label-in-name-mismatch",
      wcag: "2.5.3",
      description: `Visible label “${row.visible.slice(0, 60)}” is not contained in accessible name “${row.name.slice(0, 60)}” (speech-input / label-in-name heuristic).`,
      severity: "serious",
      selector: row.tag,
      html: row.html,
      issueStatus: "needs_review",
    });
  }

  // 2.1.4 Character Key Shortcuts
  const seenKeys = new Set<string>();
  for (const row of snap.singleKeyAttrs) {
    if (!isSingleCharacterShortcut(row.value)) continue;
    const key = `${row.attr}:${row.value.toLowerCase()}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    out.push({
      ruleId: "custom-character-key-shortcut",
      wcag: "2.1.4",
      description: `Single-character shortcut via \`${row.attr}="${row.value.slice(0, 40)}"\` — confirm users can turn off, remap, or activate only on focus (WCAG 2.1.4).`,
      severity: "moderate",
      selector: `[${row.attr}]`,
      html: row.html,
      issueStatus: "needs_review",
    });
  }
  for (const src of snap.scriptTexts) {
    if (
      /addEventListener\s*\(\s*['"]key(down|press|up)['"]/.test(src) &&
      /(?:event|e)\.(?:key|code|keyCode|which)/.test(src) &&
      !/ctrlKey|altKey|metaKey|shiftKey/.test(src)
    ) {
      out.push({
        ruleId: "custom-character-key-shortcut-script",
        wcag: "2.1.4",
        description:
          "Inline script listens for keydown/keypress without modifier checks — verify single-character shortcuts meet 2.1.4 (off / remap / focus-only).",
        severity: "moderate",
        issueStatus: "needs_review",
      });
      break;
    }
  }

  // 1.3.4 Orientation
  let orientMsg = 0;
  for (const row of snap.orientationMessages) {
    if (orientMsg >= 5) break;
    if (!looksLikeOrientationLockMessage(row.text)) continue;
    orientMsg += 1;
    out.push({
      ruleId: "custom-orientation-lock-message",
      wcag: "1.3.4",
      description: `Visible copy suggests orientation is restricted (“${row.text.slice(0, 80)}”) — content must work in portrait and landscape unless orientation is essential.`,
      severity: "serious",
      html: row.html,
      issueStatus: "needs_review",
    });
  }
  for (const css of snap.styleTexts) {
    if (cssSuggestsOrientationLock(css)) {
      out.push({
        ruleId: "custom-orientation-lock-css",
        wcag: "1.3.4",
        description:
          "Stylesheet uses `@media (orientation: …)` with hide/overflow patterns that may lock the page to one orientation.",
        severity: "moderate",
        selector: "style",
        issueStatus: "needs_review",
      });
      break;
    }
  }
  for (const src of snap.scriptTexts) {
    if (/screen\.orientation\.lock|orientation\.lock\s*\(/.test(src)) {
      out.push({
        ruleId: "custom-orientation-lock-api",
        wcag: "1.3.4",
        description:
          "Inline script calls `screen.orientation.lock` — confirm orientation lock is essential or that users can operate in both orientations.",
        severity: "moderate",
        issueStatus: "needs_review",
      });
      break;
    }
  }

  // 1.4.13 Content on Hover or Focus
  let titleCount = 0;
  for (const row of snap.titleHovers) {
    if (titleCount >= 20) break;
    if (!titleLooksLikeHoverContent(row.title, row.name)) continue;
    titleCount += 1;
    out.push({
      ruleId: "custom-hover-title-tooltip",
      wcag: "1.4.13",
      description:
        "`title` attribute provides additional hover content that typically cannot be dismissed without moving the pointer — prefer dismissible, hoverable, persistent content (1.4.13).",
      severity: "moderate",
      selector: "[title]",
      html: row.html,
      issueStatus: "needs_review",
    });
  }
  for (const tip of snap.tooltipChrome.slice(0, 15)) {
    out.push({
      ruleId: "custom-hover-tooltip-chrome",
      wcag: "1.4.13",
      description:
        "Tooltip / tip chrome detected — verify hover/focus-triggered content is dismissible (Esc), hoverable, and persistent until dismissed or focus/hover ends.",
      severity: "minor",
      html: tip.html,
      issueStatus: "needs_review",
    });
  }

  // 4.1.3 Status Messages (strengthen)
  let statusCount = 0;
  for (const row of snap.statusChrome) {
    if (statusCount >= 15) break;
    if (!looksLikeStatusChromeClass(row.className)) continue;
    if (row.hasLive) continue;
    statusCount += 1;
    out.push({
      ruleId: "custom-status-chrome-no-live-region",
      wcag: "4.1.3",
      description:
        "Toast/snackbar/notification chrome lacks `role=status|alert` or `aria-live` — status messages should be programmatically determinable without receiving focus (4.1.3).",
      severity: "moderate",
      html: row.html,
      issueStatus: "needs_review",
    });
  }
  if (snap.hasAriaInvalid && !snap.hasAnyLiveRegion) {
    out.push({
      ruleId: "custom-status-aria-invalid-no-live-region",
      wcag: "4.1.3",
      description:
        "Page has `aria-invalid=true` but no live region / status role — confirm error/status messages are announced without moving focus.",
      severity: "moderate",
      issueStatus: "needs_review",
    });
  }

  // 2.5.4 Motion Actuation
  for (const src of snap.scriptTexts) {
    if (scriptSuggestsMotionActuation(src)) {
      out.push({
        ruleId: "custom-motion-actuation-api",
        wcag: "2.5.4",
        description:
          "Inline script references device orientation/motion / accelerometer APIs — confirm a UI alternative exists and motion actuation can be disabled (2.5.4).",
        severity: "moderate",
        issueStatus: "needs_review",
      });
      break;
    }
  }

  // 2.5.1 Pointer Gestures
  for (const g of snap.gestureHints.slice(0, 10)) {
    if (!looksLikePathGestureHandler(g.hint) && !looksLikePathGestureHandler(g.html)) continue;
    out.push({
      ruleId: "custom-pointer-gesture-handler",
      wcag: "2.5.1",
      description:
        "Path / multipoint gesture handler or `touch-action: none` detected — confirm a single-pointer alternative exists unless the gesture is essential (2.5.1).",
      severity: "moderate",
      html: g.html,
      issueStatus: "needs_review",
    });
  }
  for (const css of snap.styleTexts) {
    if (looksLikePathGestureHandler(css) && /touch-action\s*:\s*none/i.test(css)) {
      out.push({
        ruleId: "custom-pointer-gesture-css",
        wcag: "2.5.1",
        description:
          "Stylesheet sets `touch-action: none` — review whether path/multipoint gestures lack a single-pointer alternative (2.5.1).",
        severity: "minor",
        selector: "style",
        issueStatus: "needs_review",
      });
      break;
    }
  }

  return out;
}
