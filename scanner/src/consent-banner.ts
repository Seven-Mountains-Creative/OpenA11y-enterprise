import type { Frame, Page } from "playwright";
import {
  CONSENT_BANNER_CSS_SELECTORS,
  isCmpHelperIframeHtml,
  isConsentBannerFinding,
} from "@global-wcag/shared";
import type { ScanIssue } from "@global-wcag/shared";
import {
  settleAfterPossibleConsentNavigation,
  watchMainFrameNavigation,
} from "./navigation-settle.js";
import type { ScanProgressFn } from "./progress.js";

export { CONSENT_BANNER_CSS_SELECTORS, isCmpHelperIframeHtml, isConsentBannerFinding };

/** Primary Accept / Allow controls for common CMPs (prefer these over Reject). */
export const CONSENT_ACCEPT_CSS_SELECTORS = [
  "#onetrust-accept-btn-handler",
  "#accept-recommended-btn-handler",
  ".ot-sdk-container #onetrust-accept-btn-handler",
  "#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll",
  "#CybotCookiebotDialogBodyButtonAccept",
  "#CybotCookiebotDialogBodyLevelButtonAccept",
  "button#CybotCookiebotDialogBodyButtonAccept",
  "#cookie_action_close_header",
  ".cli-plugin-button.cli-plugin-main-button",
  "#cookie-law-info-bar .cli-plugin-main-button",
  ".cc-btn.cc-dismiss",
  ".cc-btn.cc-allow",
  ".cc-allow",
  "#truste-consent-button",
  ".trustarc-agree-btn",
  "#consent_prompt_submit",
  ".qc-cmp2-summary-buttons button[mode='primary']",
  "button[mode='primary'].qc-cmp2-action-button",
  "#didomi-notice-agree-button",
  "#moove_gdpr_cookie_info_bar .moove-gdpr-infobar-allow-all",
  ".cmplz-btn.cmplz-accept",
  ".cmplz-accept",
  "#osano-cm-accept-all",
  ".osano-cm-accept-all",
  "button[data-tid='banner-accept']",
  "#cky-btn-accept",
  ".cky-btn-accept",
  "#borlabs-cookie-banner .brlbs-btn-accept-all",
  ".iubenda-cs-accept-btn",
  "#wt-cli-accept-all-btn",
  /* Universal Consent Privacy Framework (WordPress) — Accept can soft-reload with ?_ucpf= */
  "#ucpf-banner button.ucpf-banner__btn--accept",
  "#ucpf-banner .ucpf-banner__actions button",
  "#ucpf-banner button",
].join(", ");

/**
 * Button accessible-name / visible-label patterns for Accept (never Reject-first).
 * Exported for unit tests.
 */
export const CONSENT_ACCEPT_NAME_RE =
  /^(accept(\s+all|\s+cookies)?|allow(\s+all|\s+cookies|\s+&?\s*continue)?|agree(\s+and\s+continue|\s+to\s+all)?|i\s+agree|got\s+it|ok,\s*continue|continue|consent)$/i;

/** Looser Accept match when the control also sits in cookie/consent chrome. */
export const CONSENT_ACCEPT_LOOSE_RE =
  /\b(accept(\s+all)?|allow(\s+all)?|agree(\s+to\s+all)?|i\s+agree)\b/i;

const CONSENT_REJECT_NAME_RE = /\b(reject(\s+all)?|deny(\s+all)?|decline|refuse)\b/i;

/**
 * True when the selector is specific enough that `locator(sel).first()` is likely
 * the same node axe/custom intended (avoids bare `svg`/`iframe` matching the wrong node).
 */
export function selectorSafeForConsentDomCheck(selector: string): boolean {
  const sel = (selector ?? "").trim();
  if (!sel) return false;
  if (/[#.\[\]>]/.test(sel) || sel.includes(">>")) return true;
  // Multi-token paths are usually specific enough.
  return sel.split(/\s+/).filter(Boolean).length > 1;
}

function consentTextSignals(sample: string): boolean {
  return /cookie|consent|gdpr|ccpa|privacy\s+choices|privacy\s+and\s+cookies|nonessential|manage\s+cookies|your\s+privacy/i.test(
    sample
  );
}

/** In-page: element is inside a known CMP / cookie-banner container. */
export async function elementInsideConsentBanner(
  page: Page,
  selector: string
): Promise<boolean> {
  const sel = (selector ?? "").trim();
  if (!sel) return false;
  if (isConsentBannerFinding({ selector: sel })) return true;
  if (!selectorSafeForConsentDomCheck(sel)) return false;

  try {
    const loc = page.locator(sel).first();
    if ((await loc.count()) === 0) return false;
    return await loc.evaluate((el, cmpSel) => {
      try {
        if (el.closest(cmpSel)) return true;
      } catch {
        /* invalid selector list in exotic documents */
      }
      // Generic fixed/dialog ancestors that announce cookies/consent in their own text/label.
      let node: Element | null = el;
      let depth = 0;
      while (node && depth < 10) {
        const id = (node.id || "").toLowerCase();
        const cls = (typeof node.className === "string" ? node.className : "").toLowerCase();
        const role = (node.getAttribute("role") || "").toLowerCase();
        const label = (
          node.getAttribute("aria-label") ||
          node.getAttribute("aria-labelledby") ||
          ""
        ).toLowerCase();
        let labelledText = "";
        const labelledBy = node.getAttribute("aria-labelledby");
        if (labelledBy) {
          labelledText = labelledBy
            .split(/\s+/)
            .map((lid) => document.getElementById(lid)?.textContent || "")
            .join(" ")
            .toLowerCase()
            .slice(0, 240);
        }
        const textSample =
          role === "dialog" || role === "alertdialog"
            ? ((node as HTMLElement).innerText || node.textContent || "").slice(0, 600).toLowerCase()
            : "";
        const combined = `${id} ${cls} ${role} ${label} ${labelledText} ${textSample}`;
        const looksCmp =
          /cookie|consent|gdpr|ccpa|onetrust|cookiebot|osano|didomi|usercentrics|trustarc|quantcast|privacy\s+choices|privacy\s+and\s+cookies|nonessential|manage\s+cookies|your\s+privacy/.test(
            combined
          );
        const looksChrome =
          /banner|dialog|popup|overlay|modal|notice|widget|bar|drawer/.test(combined) ||
          role === "dialog" ||
          role === "alertdialog";
        if (looksCmp && looksChrome) return true;

        // Fixed full-viewport overlay whose text is clearly a privacy/cookie choice UI.
        try {
          const st = getComputedStyle(node);
          if (
            st.position === "fixed" &&
            looksCmp &&
            /cookie|consent|gdpr|privacy|accept\s+all|reject\s+all/.test(textSample || combined)
          ) {
            return true;
          }
        } catch {
          /* ignore */
        }

        node = node.parentElement;
        depth += 1;
      }
      return false;
    }, CONSENT_BANNER_CSS_SELECTORS);
  } catch {
    return false;
  }
}

/**
 * Drop findings whose target node is a CMP/cookie-banner (or helper iframe).
 * Returns kept issues + how many were excluded from the automated set.
 */
export async function filterConsentBannerIssues(
  page: Page,
  issues: ScanIssue[]
): Promise<{ kept: ScanIssue[]; excluded: number }> {
  const kept: ScanIssue[] = [];
  let excluded = 0;

  for (const issue of issues) {
    if (issue.source === "manual_template") {
      kept.push(issue);
      continue;
    }

    const html = issue.elementHtmlSnippet ?? "";
    if (isConsentBannerFinding(issue) || isCmpHelperIframeHtml(html)) {
      excluded += 1;
      continue;
    }

    if (issue.selector && (await elementInsideConsentBanner(page, issue.selector))) {
      excluded += 1;
      continue;
    }

    kept.push(issue);
  }

  return { kept, excluded };
}

/** Skip custom-check nodes that live under a CMP container (runs inside page.evaluate). */
export function consentBannerSkipScript(): string {
  return CONSENT_BANNER_CSS_SELECTORS;
}

async function tryClickAcceptInRoot(
  root: Page | Frame
): Promise<{ clicked: boolean; how?: string }> {
  // Vendor CSS first (deterministic).
  try {
    const vendor = root.locator(CONSENT_ACCEPT_CSS_SELECTORS).first();
    if ((await vendor.count()) > 0 && (await vendor.isVisible().catch(() => false))) {
      await vendor.click({ timeout: 8_000, force: true });
      return { clicked: true, how: "vendor-css" };
    }
  } catch {
    /* try name-based next */
  }

  // Role + accessible name (first-party banners like poconoshalfoff.com).
  const nameCandidates = [
    /accept all/i,
    /allow all/i,
    /accept cookies/i,
    /allow cookies/i,
    /^accept$/i,
    /^agree$/i,
    /i agree/i,
    /agree and continue/i,
    /got it/i,
  ];
  for (const name of nameCandidates) {
    try {
      const btn = root.getByRole("button", { name }).first();
      if ((await btn.count()) === 0) continue;
      if (!(await btn.isVisible().catch(() => false))) continue;
      const label = ((await btn.innerText().catch(() => "")) || "").trim();
      if (CONSENT_REJECT_NAME_RE.test(label) && !CONSENT_ACCEPT_LOOSE_RE.test(label)) continue;
      await btn.click({ timeout: 8_000 });
      return { clicked: true, how: `role-button:${name}` };
    } catch {
      /* next pattern */
    }
  }

  // Last resort: visible buttons whose label matches Accept and nearby chrome mentions cookies.
  try {
    const clicked = await root.evaluate(
      ({ rejectSource, acceptSource }) => {
        const rejectRe = new RegExp(rejectSource, "i");
        const acceptRe = new RegExp(acceptSource, "i");
        const buttons = Array.from(
          document.querySelectorAll(
            "button, [role='button'], input[type='button'], input[type='submit'], a"
          )
        );
        for (const el of buttons) {
          const text = (
            (el as HTMLElement).innerText ||
            (el as HTMLInputElement).value ||
            el.getAttribute("aria-label") ||
            ""
          )
            .replace(/\s+/g, " ")
            .trim();
          if (!text || text.length > 48) continue;
          if (rejectRe.test(text) && !acceptRe.test(text)) continue;
          if (!acceptRe.test(text)) continue;
          let node: Element | null = el;
          let chrome = false;
          for (let i = 0; i < 8 && node; i++) {
            const sample = `${node.id} ${typeof node.className === "string" ? node.className : ""} ${
              node.getAttribute("role") || ""
            } ${(node as HTMLElement).innerText?.slice(0, 280) || ""}`.toLowerCase();
            if (/cookie|consent|gdpr|privacy\s+choices|privacy\s+and\s+cookies|ccpa/.test(sample)) {
              chrome = true;
              break;
            }
            node = node.parentElement;
          }
          if (!chrome) continue;
          (el as HTMLElement).click();
          return true;
        }
        return false;
      },
      { rejectSource: CONSENT_REJECT_NAME_RE.source, acceptSource: CONSENT_ACCEPT_LOOSE_RE.source }
    );
    if (clicked) return { clicked: true, how: "dom-walk" };
  } catch {
    /* ignore */
  }

  return { clicked: false };
}

async function waitForConsentChromeGone(page: Page): Promise<void> {
  await page
    .waitForFunction(
      () => {
        const nodes = Array.from(
          document.querySelectorAll(
            '[role="dialog"], [role="alertdialog"], #onetrust-banner-sdk, #CybotCookiebotDialog, #cookie-law-info-bar, .cc-window, #osano-cm-window, #qc-cmp2-container, #didomi-host, #ucpf-banner, #ucpf-prefs'
          )
        );
        for (const n of nodes) {
          const st = getComputedStyle(n);
          if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) continue;
          const text = ((n as HTMLElement).innerText || "").slice(0, 500);
          if (/accept all|allow all|reject all|privacy and cookies|cookiebot|onetrust|we use cookies|your privacy choices/i.test(text)) {
            return false;
          }
        }
        return true;
      },
      { timeout: 12_000 }
    )
    .catch(() => {});
}

/**
 * Detect common cookie/consent banners and click Accept / Allow (never Reject-first)
 * before axe/custom checks and Proof screenshots. Handles same-origin iframes lightly.
 */
export async function dismissConsentBannerIfPresent(
  page: Page,
  log: ScanProgressFn
): Promise<boolean> {
  try {
    // Give late-loading CMPs a short window without stalling every page.
    await page.waitForTimeout(450);

    // UCPF and similar CMPs may navigate after Accept with a consent token in the URL.
    // Start watching before the click so a delayed reload is not missed.
    const navWatch = watchMainFrameNavigation(page, 7_000);

    let result = await tryClickAcceptInRoot(page);

    if (!result.clicked) {
      for (const frame of page.frames()) {
        if (frame === page.mainFrame()) continue;
        try {
          result = await tryClickAcceptInRoot(frame);
          if (result.clicked) break;
        } catch {
          /* cross-origin / detached */
        }
      }
    }

    if (!result.clicked) {
      navWatch.cancel();
      return false;
    }

    log({
      phase: "navigate",
      message: `Consent / cookie banner Accept clicked (${result.how ?? "unknown"}) — waiting for chrome to clear…`,
      at: new Date().toISOString(),
    });

    await waitForConsentChromeGone(page);
    await page.waitForTimeout(250);
    await settleAfterPossibleConsentNavigation(page, navWatch.promise, log);

    log({
      phase: "navigate",
      message: `Consent / cookie banner dismissed (or no longer blocking). Settled URL: ${page.url()}`,
      at: new Date().toISOString(),
    });
    return true;
  } catch (e) {
    log({
      phase: "navigate",
      message: `Consent banner dismiss did not complete: ${e instanceof Error ? e.message : String(e)}`,
      at: new Date().toISOString(),
    });
    return false;
  }
}

/** Pure helper for tests — classify a control label as Accept vs Reject. */
export function isConsentAcceptLabel(label: string): boolean {
  const t = (label || "").replace(/\s+/g, " ").trim();
  if (!t) return false;
  if (CONSENT_REJECT_NAME_RE.test(t) && !CONSENT_ACCEPT_LOOSE_RE.test(t)) return false;
  return CONSENT_ACCEPT_NAME_RE.test(t) || CONSENT_ACCEPT_LOOSE_RE.test(t);
}

export function consentTextLooksLikeBanner(sample: string): boolean {
  return consentTextSignals(sample);
}
