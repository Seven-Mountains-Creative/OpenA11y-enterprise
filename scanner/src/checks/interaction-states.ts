import type { Page } from "playwright";
import { CONSENT_BANNER_CSS_SELECTORS } from "@global-wcag/shared";
import type { CustomFinding } from "./types.js";

/**
 * Extra interaction states beyond disclosure/dialog pack:
 * tabs (aria-selected), carousels/next-prev, language switchers, search suggest,
 * cookie banner Reject path re-scan, sort/filter disclosures.
 */
export async function runInteractionStatesPack(page: Page): Promise<CustomFinding[]> {
  const out: CustomFinding[] = [];
  const pageUrl = page.url();
  let acted = 0;

  // --- Tabs: click unselected tab ---
  try {
    const tab = page.locator('[role="tab"][aria-selected="false"], [role="tab"]:not([aria-selected="true"])').first();
    if ((await tab.count()) > 0) {
      await tab.click({ timeout: 2_000 }).catch(() => null);
      await page.waitForTimeout(150);
      acted += 1;
      const tabState = await page.evaluate(() => {
        const selected = document.querySelectorAll('[role="tab"][aria-selected="true"]');
        const tabs = document.querySelectorAll('[role="tab"]');
        const panels = document.querySelectorAll('[role="tabpanel"]');
        const unnamed = Array.from(tabs).filter((t) => {
          const name =
            (t.getAttribute("aria-label") || "").trim() ||
            (t.textContent || "").replace(/\s+/g, " ").trim();
          return !name;
        }).length;
        return { selected: selected.length, tabs: tabs.length, panels: panels.length, unnamed };
      });
      if (tabState.tabs > 0 && tabState.selected === 0) {
        out.push({
          ruleId: "custom-interaction-tab-no-selected",
          wcag: "4.1.2",
          description: "Tab list has tabs but none with aria-selected=\"true\" after interaction.",
          severity: "moderate",
          issueStatus: "needs_review",
        });
      }
      if (tabState.unnamed > 0) {
        out.push({
          ruleId: "custom-interaction-tab-missing-name",
          wcag: "4.1.2",
          description: `${tabState.unnamed} tab control(s) lack an accessible name.`,
          severity: "serious",
          issueStatus: "warning",
        });
      }
      if (tabState.panels === 0 && tabState.tabs >= 2) {
        out.push({
          ruleId: "custom-interaction-tab-missing-panel",
          wcag: "1.3.1",
          description: "Tab widgets found without any role=\"tabpanel\" (structure heuristic).",
          severity: "moderate",
          issueStatus: "needs_review",
        });
      }
    }
  } catch {
    /* optional */
  }

  // --- Carousel / next-prev ---
  try {
    const next = page
      .locator(
        [
          'button[aria-label*="next" i]',
          'button[aria-label*="previous" i]',
          'button[aria-label*="prev" i]',
          '[class*="carousel"] button',
          '[class*="swiper"] .swiper-button-next',
          '[data-carousel] button',
          'button[aria-controls*="carousel" i]',
        ].join(", ")
      )
      .first();
    if ((await next.count()) > 0) {
      const label = ((await next.getAttribute("aria-label").catch(() => null)) || "").trim();
      const text = ((await next.textContent().catch(() => null)) || "").replace(/\s+/g, " ").trim();
      if (!label && !text) {
        out.push({
          ruleId: "custom-interaction-carousel-control-unnamed",
          wcag: "4.1.2",
          description: "Carousel / slider control lacks an accessible name.",
          severity: "serious",
          issueStatus: "warning",
        });
      }
      await next.click({ timeout: 2_000 }).catch(() => null);
      await page.waitForTimeout(150);
      acted += 1;
    }
  } catch {
    /* optional */
  }

  // --- Language switcher ---
  try {
    const lang = page
      .locator(
        [
          'a[hreflang]',
          '[aria-label*="language" i]',
          '[aria-label*="idioma" i]',
          'select[name*="lang" i]',
          '.language-switcher a',
          '.lang-switcher a',
          '[data-language-switcher] a',
          'nav[aria-label*="language" i] a',
        ].join(", ")
      )
      .first();
    if ((await lang.count()) > 0) {
      const name =
        ((await lang.getAttribute("aria-label").catch(() => null)) || "").trim() ||
        ((await lang.textContent().catch(() => null)) || "").replace(/\s+/g, " ").trim();
      if (!name) {
        out.push({
          ruleId: "custom-interaction-lang-switcher-unnamed",
          wcag: "4.1.2",
          description: "Language switcher control lacks an accessible name.",
          severity: "moderate",
          issueStatus: "needs_review",
        });
      }
      // Do not navigate away — only open disclosures if button/listbox
      const tag = await lang.evaluate((el) => el.tagName.toLowerCase()).catch(() => "");
      if (tag === "button" || tag === "summary") {
        await lang.click({ timeout: 1_500 }).catch(() => null);
        await page.waitForTimeout(120);
        acted += 1;
      }
    }
  } catch {
    /* optional */
  }

  // --- Search suggest ---
  try {
    const search = page
      .locator(
        'input[type="search"], input[role="searchbox"], input[name*="search" i], input[aria-label*="search" i]'
      )
      .first();
    if ((await search.count()) > 0) {
      await search.click({ timeout: 1_500 }).catch(() => null);
      await search.fill("a", { timeout: 1_500 }).catch(() => null);
      await page.waitForTimeout(280);
      acted += 1;
      const suggest = await page.evaluate(() => {
        const listbox = document.querySelector('[role="listbox"], [role="combobox"][aria-expanded="true"]');
        const popup = document.querySelector('[role="listbox"] [role="option"], .autocomplete, .suggestions, [class*="suggest"]');
        const expanded = document.querySelector('input[aria-expanded="true"], [role="combobox"][aria-expanded="true"]');
        return {
          hasListbox: Boolean(listbox || popup),
          expanded: Boolean(expanded),
          options: document.querySelectorAll('[role="option"]').length,
        };
      });
      if (suggest.hasListbox || suggest.expanded) {
        if (suggest.options > 0) {
          const unnamedOpts = await page.evaluate(() => {
            return Array.from(document.querySelectorAll('[role="option"]')).filter((o) => {
              const n =
                (o.getAttribute("aria-label") || "").trim() ||
                (o.textContent || "").replace(/\s+/g, " ").trim();
              return !n;
            }).length;
          });
          if (unnamedOpts > 0) {
            out.push({
              ruleId: "custom-interaction-search-suggest-unnamed",
              wcag: "4.1.2",
              description: `Search suggestion list has ${unnamedOpts} unnamed option(s).`,
              severity: "serious",
              issueStatus: "warning",
            });
          }
        }
        out.push({
          ruleId: "custom-interaction-search-suggest-opened",
          wcag: "4.1.3",
          description: `Search suggest UI opened (${suggest.options} option(s)) — verify aria-live / combobox pattern.`,
          severity: "minor",
          issueStatus: "needs_review",
        });
      }
      await search.fill("", { timeout: 1_000 }).catch(() => null);
    }
  } catch {
    /* optional */
  }

  // --- Sort / filter disclosure ---
  try {
    const filter = page
      .locator(
        [
          'button[aria-expanded="false"][aria-label*="filter" i]',
          'button[aria-expanded="false"][aria-label*="sort" i]',
          'button[aria-haspopup][aria-label*="filter" i]',
          'button[aria-haspopup][aria-label*="sort" i]',
          '[data-filter] button[aria-expanded="false"]',
          '[data-sort] button[aria-expanded="false"]',
          "summary",
        ].join(", ")
      )
      .first();
    // Prefer filter/sort-labelled summary when present
    const sortFilterSummary = page.getByRole("button", { name: /filter|sort/i }).first();
    const filterTarget =
      (await filter.count()) > 0
        ? filter
        : (await sortFilterSummary.count()) > 0
          ? sortFilterSummary
          : null;
    if (filterTarget) {
      await filterTarget.click({ timeout: 2_000 }).catch(() => null);
      await page.waitForTimeout(150);
      acted += 1;
      const open = await page.evaluate((cmpSel) => {
        const inConsent = (el: Element) => {
          try {
            return Boolean(el.closest(cmpSel));
          } catch {
            return false;
          }
        };
        const regions = Array.from(
          document.querySelectorAll(
            '[aria-expanded="true"], details[open], [role="listbox"], [role="menu"], [role="dialog"]'
          )
        ).filter((el) => !inConsent(el));
        const empty = regions.flatMap((root) =>
          Array.from(root.querySelectorAll("button, a[href], input, select")).filter((el) => {
            const name =
              (el.getAttribute("aria-label") || "").trim() ||
              (el.textContent || "").replace(/\s+/g, " ").trim() ||
              (el.getAttribute("title") || "").trim() ||
              (el.getAttribute("placeholder") || "").trim();
            return !name;
          })
        );
        return { regionCount: regions.length, emptyNames: empty.length };
      }, CONSENT_BANNER_CSS_SELECTORS);
      if (open.emptyNames > 0) {
        out.push({
          ruleId: "custom-interaction-filter-empty-name",
          wcag: "4.1.2",
          description: `Sort/filter disclosure revealed ${open.emptyNames} control(s) without accessible names.`,
          severity: "serious",
          issueStatus: "warning",
        });
      }
    }
  } catch {
    /* optional */
  }

  // --- Cookie banner Reject path (re-scan host page after Reject, not only Accept) ---
  try {
    const reject = page
      .locator(
        [
          "#onetrust-reject-all-handler",
          "#CybotCookiebotDialogBodyButtonDecline",
          "#CybotCookiebotDialogBodyLevelButtonLevelOptinDeclineAll",
          ".cc-deny",
          ".cc-dismiss",
          "#osano-cm-denyAll",
          ".osano-cm-denyAll",
          ".cmplz-btn.cmplz-deny",
          ".cmplz-deny",
          "#cky-btn-reject",
          ".cky-btn-reject",
          "button[data-tid='banner-reject']",
          "#didomi-notice-disagree-button",
        ].join(", ")
      )
      .first();

    // Name-based reject if CMP still visible
    let clickedReject = false;
    if ((await reject.count()) > 0 && (await reject.isVisible().catch(() => false))) {
      await reject.click({ timeout: 2_000 }).catch(() => null);
      clickedReject = true;
    } else {
      clickedReject = await page.evaluate(() => {
        const re = /\b(reject(\s+all)?|deny(\s+all)?|decline|refuse)\b/i;
        const buttons = Array.from(
          document.querySelectorAll("button, a[role='button'], [role='button']")
        );
        for (const el of buttons) {
          const label =
            (el.getAttribute("aria-label") || "") + " " + ((el as HTMLElement).innerText || "");
          if (!re.test(label)) continue;
          const st = getComputedStyle(el);
          if (st.display === "none" || st.visibility === "hidden") continue;
          (el as HTMLElement).click();
          return true;
        }
        return false;
      });
    }

    if (clickedReject) {
      await page.waitForTimeout(400);
      acted += 1;
      const post = await page.evaluate((cmpSel) => {
        let bannerStill = false;
        try {
          bannerStill = Boolean(document.querySelector(cmpSel));
        } catch {
          bannerStill = false;
        }
        const empty = Array.from(
          document.querySelectorAll("a[href], button, [role='button']")
        ).filter((el, idx) => {
          if (idx > 80) return false;
          const name =
            (el.getAttribute("aria-label") || "").trim() ||
            (el.textContent || "").replace(/\s+/g, " ").trim();
          return !name;
        }).length;
        return { bannerStill, empty };
      }, CONSENT_BANNER_CSS_SELECTORS);

      out.push({
        ruleId: "custom-interaction-consent-reject-rescan",
        wcag: "4.1.2",
        description: `Cookie banner Reject path exercised; banner ${
          post.bannerStill ? "still present" : "dismissed"
        }; ${post.empty} empty-name interactive(s) sampled on host page.`,
        severity: "minor",
        issueStatus: "needs_review",
      });
      if (post.bannerStill) {
        out.push({
          ruleId: "custom-interaction-consent-reject-still-visible",
          wcag: "2.2.2",
          description: "After Reject, consent banner selectors still match visible chrome — verify dismiss / preference persistence.",
          severity: "moderate",
          issueStatus: "needs_review",
        });
      }
    }
  } catch {
    /* optional */
  }

  if (acted > 0) {
    out.push({
      ruleId: "custom-interaction-states-summary",
      wcag: "4.1.2",
      description: `Interaction states pack exercised ${acted} widget path(s) (tabs/carousel/lang/search/filter/reject) on ${pageUrl}.`,
      severity: "minor",
      issueStatus: "needs_review",
    });
  }

  return out;
}
