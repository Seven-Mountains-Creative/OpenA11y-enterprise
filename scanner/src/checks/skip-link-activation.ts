import type { Page } from "playwright";
import type { CustomFinding } from "./types.js";

/**
 * Strengthen 2.4.1: activate the first skip link via keyboard Enter and verify
 * focus / hash moved toward main content (INTERNAL_DEEP).
 */
export async function runSkipLinkActivationCheck(page: Page): Promise<CustomFinding[]> {
  try {
    const result = await page.evaluate(() => {
      const candidates = Array.from(document.querySelectorAll('a[href^="#"]')).filter((a) => {
        const t = ((a.textContent || "") + " " + (a.getAttribute("aria-label") || "")).toLowerCase();
        return /skip|saltar|überspringen|passer\s+au|aller\s+au\s+contenu|jump\s+to|bypass/.test(t);
      });
      if (candidates.length === 0) {
        return { kind: "missing" as const };
      }
      const a = candidates[0] as HTMLAnchorElement;
      const href = (a.getAttribute("href") || "").trim();
      const id = href.replace(/^#/, "");
      const target =
        (id && document.getElementById(id)) ||
        (id ? document.querySelector(`a[name="${CSS.escape(id)}"]`) : null);
      return {
        kind: "found" as const,
        href,
        hasTarget: Boolean(target),
        targetTag: target?.tagName?.toLowerCase() || null,
        targetTabIndex: target instanceof HTMLElement ? target.getAttribute("tabindex") : null,
      };
    });

    if (result.kind === "missing") {
      return [
        {
          ruleId: "skip-link-activation-missing",
          wcag: "2.4.1",
          description:
            "No skip / bypass link detected for keyboard activation check — screen reader and keyboard users may tab through chrome repeatedly.",
          severity: "serious",
          issueStatus: "needs_review",
        },
      ];
    }

    const out: CustomFinding[] = [];
    if (!result.hasTarget) {
      out.push({
        ruleId: "skip-link-activation-broken-target",
        wcag: "2.4.1",
        description: `Skip link href="${result.href}" has no matching target for activation.`,
        severity: "serious",
        issueStatus: "warning",
        selector: `a[href='${result.href}']`,
      });
      return out;
    }

    // Focus the skip link and press Enter
    const focused = await page.evaluate((href) => {
      const a = Array.from(document.querySelectorAll('a[href^="#"]')).find((el) => {
        const t = ((el.textContent || "") + " " + (el.getAttribute("aria-label") || "")).toLowerCase();
        return (
          el.getAttribute("href") === href &&
          /skip|saltar|überspringen|passer\s+au|aller\s+au\s+contenu|jump\s+to|bypass/.test(t)
        );
      }) as HTMLElement | undefined;
      if (!a) return false;
      a.focus();
      return document.activeElement === a;
    }, result.href);

    if (!focused) {
      out.push({
        ruleId: "skip-link-activation-not-focusable",
        wcag: "2.4.1",
        description: "Skip link exists but could not receive programmatic focus before activation.",
        severity: "serious",
        issueStatus: "warning",
        selector: `a[href='${result.href}']`,
      });
      return out;
    }

    await page.keyboard.press("Enter");
    await new Promise((r) => setTimeout(r, 150));

    const after = await page.evaluate((href) => {
      const id = href.replace(/^#/, "");
      const target =
        (id && document.getElementById(id)) ||
        (id ? document.querySelector(`a[name="${CSS.escape(id)}"]`) : null);
      const active = document.activeElement;
      const hashOk = id ? location.hash.replace(/^#/, "") === id : false;
      const focusOnTarget = Boolean(target && active && (active === target || target.contains(active)));
      const focusLeftSkip =
        active &&
        !(
          active instanceof HTMLAnchorElement &&
          (active.getAttribute("href") || "") === href
        );
      return { hashOk, focusOnTarget, focusLeftSkip, activeTag: active?.tagName?.toLowerCase() || null };
    }, result.href);

    if (!after.hashOk && !after.focusOnTarget) {
      out.push({
        ruleId: "skip-link-activation-no-move",
        wcag: "2.4.1",
        description: `Activating skip link "${result.href}" did not move focus or hash to the target — bypass may be broken for keyboard/SR users.`,
        severity: "serious",
        issueStatus: "warning",
        selector: `a[href='${result.href}']`,
        reproductionSteps: [
          `Open ${page.url()}`,
          "Tab to the skip link and press Enter.",
          "Confirm focus lands in main content.",
        ],
      });
    } else if (
      after.hashOk &&
      !after.focusOnTarget &&
      result.targetTabIndex === null &&
      result.targetTag &&
      !["a", "button", "input", "select", "textarea"].includes(result.targetTag)
    ) {
      out.push({
        ruleId: "skip-link-activation-target-not-tabbable",
        wcag: "2.4.1",
        description: `Skip target "${result.href}" is not focusable (consider tabindex="-1" on the landmark) — hash moved but SR/keyboard focus may stay on the skip link.`,
        severity: "moderate",
        issueStatus: "needs_review",
        selector: result.href,
      });
    }

    return out;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return [
      {
        ruleId: "skip-link-activation-runtime-error",
        wcag: "2.4.1",
        description: `Skip-link activation check failed: ${msg.slice(0, 240)}`,
        severity: "moderate",
        issueStatus: "warning",
      },
    ];
  }
}
