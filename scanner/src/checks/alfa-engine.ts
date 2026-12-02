import type { Page } from "playwright";
import { alfaRuleToWcag } from "./deep-audit-helpers.js";
import type { CustomFinding } from "./types.js";

const MAX_FINDINGS = 100;

/**
 * Siteimprove Alfa (ACT rules via @siteimprove/alfa-*) — INTERNAL_DEEP only.
 * Scrapes the live Playwright document (no re-navigation).
 */
export async function runAlfaChecks(page: Page): Promise<CustomFinding[]> {
  try {
    const { Playwright } = await import("@siteimprove/alfa-playwright");
    const { Audit, Rules } = await import("@siteimprove/alfa-test-utils");
    const { Outcome } = await import("@siteimprove/alfa-act");

    const documentHandle = await page.evaluateHandle(() => window.document);
    const alfaPage = await Playwright.toPage(documentHandle as never);
    const audit = await Audit.run(alfaPage, {
      rules: { include: Rules.aaFilter },
    });

    const out: CustomFinding[] = [];
    const url = page.url();

    for (const [, outcomes] of audit.outcomes) {
      for (const outcome of outcomes) {
        if (out.length >= MAX_FINDINGS) break;
        const isFailed = Outcome.isFailed(outcome);
        const isCantTell = Outcome.isCantTell(outcome);
        if (!isFailed && !isCantTell) continue;

        const ruleUri = String(
          (outcome.rule as { uri?: string }).uri || outcome.rule.toString()
        );
        const ruleIdMatch = /SIA-R(\d+)/i.exec(ruleUri) || /\/rules\/([^/]+)\/?$/i.exec(ruleUri);
        const ruleNum = ruleIdMatch?.[1] || "unknown";
        const title = `SIA-R${ruleNum}`;

        let selector: string | undefined;
        let html: string | undefined;
        try {
          const targetJson = outcome.target
            ? (outcome as { target: { toJSON?: () => unknown } }).target.toJSON?.()
            : undefined;
          if (targetJson && typeof targetJson === "object") {
            const t = targetJson as Record<string, unknown>;
            const pathHint =
              (typeof t.path === "string" && t.path) ||
              (typeof t.selector === "string" && t.selector) ||
              undefined;
            if (pathHint) selector = pathHint.slice(0, 240);
            if (typeof t.name === "string") html = t.name.slice(0, 320);
            else if (typeof t.type === "string") html = `<${t.type}>`.slice(0, 320);
          }
        } catch {
          /* ignore target serialize */
        }

        out.push({
          ruleId: `alfa-r${ruleNum}`.toLowerCase(),
          wcag: alfaRuleToWcag(String(ruleNum)),
          description: `Alfa ACT (${isFailed ? "failed" : "cantTell"}): ${title || `SIA-R${ruleNum}`}`,
          severity: isFailed ? "serious" : "moderate",
          issueStatus: isFailed ? "warning" : "needs_review",
          selector,
          html,
          reproductionSteps: [
            `Open ${url}`,
            `Review Siteimprove Alfa rule SIA-R${ruleNum}.`,
          ],
        });
      }
      if (out.length >= MAX_FINDINGS) break;
    }

    return out;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return [
      {
        ruleId: "alfa-runtime-error",
        wcag: "4.1.2",
        description: `Siteimprove Alfa engine failed to run: ${msg.slice(0, 240)}`,
        severity: "moderate",
        issueStatus: "warning",
      },
    ];
  }
}
