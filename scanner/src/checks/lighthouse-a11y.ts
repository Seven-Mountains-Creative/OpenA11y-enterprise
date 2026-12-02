import type { Page } from "playwright";
import { mapAxeRuleToWcag } from "../axe-mapping.js";
import {
  lighthouseAuditToWcag,
  lighthouseScoreToSeverity,
  normalizeEngineRuleId,
} from "./deep-audit-helpers.js";
import type { CustomFinding } from "./types.js";

const MAX_FINDINGS = 80;

type LhAuditResult = {
  id?: string;
  title?: string;
  description?: string;
  score?: number | null;
  scoreDisplayMode?: string;
  details?: {
    items?: Array<{
      node?: { selector?: string; snippet?: string; path?: string };
      selector?: string;
      snippet?: string;
    }>;
  };
};

type LhLhr = {
  audits?: Record<string, LhAuditResult>;
  categories?: { accessibility?: { score?: number | null } };
};

/**
 * Third accessibility engine (Lighthouse accessibility category) — INTERNAL_DEEP only.
 *
 * Runs Lighthouse in its own headless Chrome against the current URL (Playwright no longer
 * exposes a CDP wsEndpoint on `chromium.launch()` browsers). Cookies from the Playwright
 * context are forwarded via CDP when possible so post-consent state is closer.
 */
export async function runLighthouseA11yChecks(page: Page): Promise<CustomFinding[]> {
  let chrome: Awaited<ReturnType<typeof import("chrome-launcher")["launch"]>> | null = null;
  try {
    const url = page.url();
    if (!/^https?:/i.test(url)) {
      return [];
    }

    const cookies = await page.context().cookies().catch(() => []);
    const chromeLauncher = await import("chrome-launcher");
    chrome = await chromeLauncher.launch({
      chromeFlags: ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage"],
      logLevel: "silent",
    });
    const debugPort = chrome.port;

    // Forward cookies into the Lighthouse Chrome profile before the audit navigates
    if (cookies.length > 0) {
      try {
        const puppeteer = await import("puppeteer-core");
        const connect = puppeteer.connect ?? puppeteer.default?.connect;
        if (typeof connect === "function") {
          const pBrowser = await connect.call(puppeteer, {
            browserURL: `http://127.0.0.1:${debugPort}`,
            defaultViewport: null,
          });
          try {
            const pPage = (await pBrowser.pages())[0] ?? (await pBrowser.newPage());
            await pPage.setCookie(
              ...cookies.map((c) => ({
                name: c.name,
                value: c.value,
                domain: c.domain,
                path: c.path,
                expires: c.expires >= 0 ? c.expires : undefined,
                httpOnly: c.httpOnly,
                secure: c.secure,
                sameSite:
                  c.sameSite === "Strict" || c.sameSite === "Lax" || c.sameSite === "None"
                    ? c.sameSite
                    : undefined,
              }))
            );
          } finally {
            await pBrowser.disconnect();
          }
        }
      } catch {
        /* cookie bridge optional */
      }
    }

    const lighthouse = (await import("lighthouse")).default;
    const result = (await lighthouse(url, {
      port: debugPort,
      output: "json",
      logLevel: "error",
      onlyCategories: ["accessibility"],
      disableStorageReset: true,
      formFactor: "desktop",
      screenEmulation: { disabled: true },
      throttlingMethod: "provided",
    } as never)) as { lhr?: LhLhr } | LhLhr | null;

    if (!result) return [];

    const lhr: LhLhr =
      result && typeof result === "object" && "lhr" in result && result.lhr
        ? result.lhr
        : (result as LhLhr);
    const audits = lhr.audits ?? {};
    const out: CustomFinding[] = [];
    const categoryScore = lhr.categories?.accessibility?.score;

    if (typeof categoryScore === "number") {
      out.push({
        ruleId: "lighthouse-a11y-score",
        wcag: "4.1.2",
        description: `Lighthouse accessibility category score: ${Math.round(categoryScore * 100)}/100.`,
        severity: "minor",
        issueStatus: "needs_review",
        reproductionSteps: [`Open ${url}`, "Review Lighthouse accessibility category score."],
      });
    }

    for (const audit of Object.values(audits)) {
      if (out.length >= MAX_FINDINGS) break;
      if (!audit?.id) continue;
      const mode = (audit.scoreDisplayMode || "").toLowerCase();
      if (mode === "manual" || mode === "notapplicable" || mode === "informative") continue;
      if (audit.score === null || audit.score === undefined) continue;
      if (audit.score > 0) continue;

      const ruleCore = normalizeEngineRuleId(audit.id);
      const wcag =
        lighthouseAuditToWcag(audit.id) ||
        mapAxeRuleToWcag(ruleCore) ||
        mapAxeRuleToWcag(audit.id) ||
        "4.1.2";
      const items = audit.details?.items ?? [];
      const nodes =
        items.length > 0
          ? items.slice(0, 8)
          : [{ node: undefined, selector: undefined, snippet: undefined }];

      for (const item of nodes) {
        if (out.length >= MAX_FINDINGS) break;
        const selector = item.node?.selector || item.selector || item.node?.path || undefined;
        const html = item.node?.snippet || item.snippet;
        out.push({
          ruleId: `lighthouse-${audit.id}`,
          wcag,
          description: `Lighthouse a11y (${audit.id}): ${audit.title || audit.id}${
            audit.description ? ` — ${stripHtml(audit.description).slice(0, 160)}` : ""
          }`,
          severity: lighthouseScoreToSeverity(audit.score),
          issueStatus: "warning",
          selector: typeof selector === "string" ? selector.slice(0, 240) : undefined,
          html: typeof html === "string" ? html.slice(0, 320) : undefined,
          reproductionSteps: [
            `Open ${url}`,
            `Review Lighthouse accessibility audit \`${audit.id}\`.`,
          ],
        });
      }
    }

    return out;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return [
      {
        ruleId: "lighthouse-a11y-runtime-error",
        wcag: "4.1.2",
        description: `Lighthouse accessibility engine failed to run: ${msg.slice(0, 240)}`,
        severity: "moderate",
        issueStatus: "warning",
      },
    ];
  } finally {
    try {
      await chrome?.kill();
    } catch {
      /* ignore */
    }
  }
}

function stripHtml(s: string): string {
  return s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
