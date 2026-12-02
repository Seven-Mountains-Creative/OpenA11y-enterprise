import { AxeBuilder } from "@axe-core/playwright";
import {
  DEFAULT_CONFORMANCE_TARGET,
  WCAG22_RULES,
  buildInitialCriterionResults,
  mergeCriterionCoverage,
  type ConformanceStatus,
  type CriterionScanResult,
  type ScanIssue,
  type ScanReport,
  type ScanViewport,
  type WcagLevel,
} from "@global-wcag/shared";
import type { Browser, Page } from "playwright";
import { v4 as uuidv4 } from "uuid";
import { installEvaluateNameShim } from "./browser-shim.js";
import { mapAxeRuleToWcag } from "./axe-mapping.js";
import {
  extractAxeContrastData,
  triageColorContrastFinding,
} from "./contrast-triage.js";
import {
  dismissConsentBannerIfPresent,
  elementInsideConsentBanner,
  isCmpHelperIframeHtml,
  isConsentBannerFinding,
} from "./consent-banner.js";
import { measureReflow, runCustomChecks } from "./custom-checks.js";
import { findCoverageGaps } from "./checks/deep-audit-helpers.js";
import { runInternalDeepPacks } from "./checks/deep-packs.js";
import { dismissPleskInterstitialIfPresent } from "./plesk-bypass.js";
import {
  isDestroyedExecutionContextError,
  settleMainFrame,
  withDestroyedContextRetry,
} from "./navigation-settle.js";
import { createProgressLogger, type ScanProgressFn } from "./progress.js";
import { sampleCdpAxNodesForStorage } from "./sr-preview.js";
import {
  applyRepresentativeSampling,
  canonicalAuditUrl,
  discoverUrlsFromSitemaps,
  highValuePageScore,
  isLikelyHtmlDocumentUrl,
  normalizePageUrl,
  prioritizeHighValueUrls,
  sameOrigin,
  shouldRejectAuditUrl,
  sitemapDiscoveryBudget,
} from "./url-discovery.js";
import { DEFAULT_VIEWPORTS, REFLOW_VIEWPORT } from "./viewports.js";

/** Default: `domcontentloaded` — avoids hanging on endless background requests (unlike `networkidle`). */
const DEFAULT_NAV_WAIT: "commit" | "domcontentloaded" | "load" | "networkidle" = "domcontentloaded";
const DEFAULT_NAV_TIMEOUT_MS = 55_000;
const DEFAULT_RELOAD_TIMEOUT_MS = 45_000;

export interface ScanOptions {
  url: string;
  viewports?: ScanViewport[];
  /** Default false — per-element screenshots are slow and can feel “stuck”. Set true when you need evidence thumbnails. */
  captureScreenshots?: boolean;
  /** Cap JPEG evidence captures per scan (sales/comprehensive). Default unlimited when screenshots on. */
  maxScreenshotIssues?: number;
  maxDomChars?: number;
  /** Live status lines for streaming clients */
  onProgress?: ScanProgressFn;
  /** Override Playwright wait strategy (use `networkidle` only if you know the site settles). */
  navigationWaitUntil?: "commit" | "domcontentloaded" | "load" | "networkidle";
  navigationTimeoutMs?: number;
  reloadTimeoutMs?: number;
  /** Sent on every request — pair with a Cloudflare / WAF custom rule (e.g. secret header). */
  extraHeaders?: Record<string, string>;
  /** Helps avoid naive headless fingerprinting; also set via env `SCAN_DEFAULT_USER_AGENT`. */
  userAgent?: string;
  /**
   * Dismiss Plesk “technical domain” staging interstitial (`#warning` / `#onContinue`).
   * Default true — set false for strict environments.
   */
  pleskInterstitialBypass?: boolean;
  /** When bypassing Plesk, tick “trusted for 90 days” (`#dontShowCheck`). Default true. */
  pleskTrustTechnicalDomain?: boolean;
  /**
   * When true (default), discover same-origin URLs from sitemaps (filtered + sampled) and audit up to `maxPages`.
   * Optional `followInPageLinks` adds URLs from `<a href>` on each page. Set false to audit only the seed `url`.
   */
  crawlSite?: boolean;
  /** Max distinct pages to fully audit when `crawlSite` is true. Default 150, hard cap 500. */
  maxPages?: number;
  /**
   * When true, enqueue same-origin links found on each audited page (can add many URLs).
   * Default false — only sitemap-derived URLs plus representative de-duplication are used.
   */
  followInPageLinks?: boolean;
  /**
   * Max URLs per duplicate-heavy path pattern (WooCommerce-style `/product/…`, `/events/…`, blog posts).
   * Default 1 (one product page, one event-style page, etc.).
   */
  crawlSamplePerDuplicatePattern?: number;
  /**
   * Cap nested sitemap index / child documents fetched during discovery.
   * When omitted, scales down automatically for small `maxPages` (sales demo) budgets.
   */
  maxSitemapDocuments?: number;
  /**
   * Prefer home / about / contact / services-style URLs when filling the audit queue.
   * Default true for crawls.
   */
  preferHighValuePages?: boolean;
  /** Override post-navigation quiet settle (ms). Sales demo uses a lower value. */
  settleQuietMs?: number;
  /** Override post-navigation settle ceiling (ms). */
  settleMaxMs?: number;
  /** Adds axe-core `best-practice` tag on top of WCAG tag sets. Default false. */
  axeIncludeBestPractice?: boolean;
  /**
   * Run heavy INTERNAL_DEEP packs: IBM + Lighthouse a11y engines, interaction states/re-scan,
   * PDF bytes, contrast-over-images, media-deep, text-spacing, target-size, live regions,
   * form-error ID, reading-order, mobile 375, coverage gaps. Keep false for sales QUICK.
   */
  deepAuditPacks?: boolean;
  /**
   * Emit four `manual_template` rows (Perceivable / Operable / Understandable / Robust) listing every WCAG 2.2
   * success criterion in `wcagConformanceScope`. Default true.
   */
  includeWcagPrincipleChecklists?: boolean;
  /** Emit `manual_template` stubs for each WCAG 2.2 new success criterion in scope. Default true. */
  includeWcag22NewStubs?: boolean;
  /** Which conformance levels appear in principle checklists and WCAG 2.2 new stubs. Default A+AA. */
  wcagConformanceScope?: "A+AA" | "A+AA+AAA";
}

type AuditPageTuning = Pick<
  ScanOptions,
  | "includeWcagPrincipleChecklists"
  | "includeWcag22NewStubs"
  | "wcagConformanceScope"
  | "axeIncludeBestPractice"
  | "deepAuditPacks"
>;

const DISCLAIMER =
  "This tool assists WCAG 2.1/2.2 evaluation (A/AA automation focus). Automated and assisted checks cannot prove full conformance. Complete processes, assisted review, manual verification, and documented exceptions are required before any conformance claim.";

function clampInt(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, Math.floor(n)));
}

function axeImpact(
  impact?: string | null
): "minor" | "moderate" | "serious" | "critical" {
  switch (impact ?? undefined) {
    case "critical":
      return "critical";
    case "serious":
      return "serious";
    case "moderate":
      return "moderate";
    default:
      return "minor";
  }
}

function levelForCriterion(id: string): WcagLevel {
  const rule = WCAG22_RULES.find((r) => r.id === id);
  return rule?.level ?? "AA";
}

function initialCriterionResults(): CriterionScanResult[] {
  return buildInitialCriterionResults();
}

function normalizeHeaders(raw?: Record<string, unknown>): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string" && v.length > 0 && k.trim()) {
      out[k.trim()] = v;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

function navigationFailureHint(message: string): string {
  const m = message.toLowerCase();
  if (/cloudflare|cf-ray|challenge|just a moment|attention required|bot fight|forbidden|403/.test(m)) {
    return " Response looks like CDN/WAF or bot protection (often Cloudflare). Allowlist the scanner egress IP, add a verified custom header in the scan request (`extraHeaders`), or use a less restrictive wait strategy.";
  }
  if (/net::err_|certificate|ssl|tls/.test(m)) {
    return " Check TLS/certificate issues or try from a network that trusts the site certificate.";
  }
  if (/timeout|timed out/.test(m)) {
    return " Try `domcontentloaded` or `commit` wait (defaults), increase `navigationTimeoutMs`, or reduce WAF sensitivity for the scanner.";
  }
  if (/execution context was destroyed|most likely because of a navigation|target closed|frame was detached/i.test(m)) {
    return " The page navigated again while checks ran (redirect, consent reload, SPA). The scanner retries once after settle; if this persists, try a longer settle or scan a stable URL.";
  }
  return "";
}

function playwrightInterruptedIssue(pageUrl: string, msg: string): ScanIssue {
  const hint = navigationFailureHint(msg);
  return {
    id: uuidv4(),
    status: "fail",
    source: "playwright",
    pageUrl,
    wcagCriterion: "4.1.2",
    level: "A",
    impact: "critical",
    reproductionSteps: [`Open ${pageUrl}`, "Wait for consent/redirects to finish", "Re-run accessibility checks"],
    expectedBehavior: "Page stays stable long enough for automated evaluation.",
    actualBehavior: `Audit interrupted: ${msg}`,
    recommendedFix:
      "Stabilize client-side redirects and consent reloads before automated scans, or retry the URL." + hint,
    autoFixAvailable: false,
    humanReviewRequired: true,
  };
}

async function collectNavigableSameOriginLinks(page: Page, origin: string): Promise<string[]> {
  const raw = await page.evaluate((org: string) => {
    const out: string[] = [];
    const seen = new Set<string>();
    let originUrl: string;
    try {
      originUrl = new URL(org).origin;
    } catch {
      return out;
    }
    for (const a of Array.from(document.querySelectorAll("a[href]"))) {
      const href = a.getAttribute("href");
      if (!href) continue;
      const t = href.trim().toLowerCase();
      if (
        t.startsWith("javascript:") ||
        t.startsWith("mailto:") ||
        t.startsWith("tel:") ||
        t === "#"
      ) {
        continue;
      }
      try {
        const u = new URL(href, location.href);
        u.hash = "";
        if (u.origin !== originUrl) continue;
        const s = u.href;
        if (seen.has(s)) continue;
        seen.add(s);
        out.push(s);
      } catch {
        /* ignore */
      }
    }
    return out;
  }, origin);

  const out: string[] = [];
  const seen = new Set<string>();
  for (const h of raw) {
    const n = normalizePageUrl(h);
    if (!n || !isLikelyHtmlDocumentUrl(n)) continue;
    if (seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out;
}

/** Axe + custom checks + reflow for the current loaded document (no navigation). */
async function auditLoadedPage(
  page: Page,
  log: ScanProgressFn,
  viewports: ScanViewport[],
  wantScreenshots: boolean,
  navWait: "commit" | "domcontentloaded" | "load" | "networkidle",
  reloadTimeoutMs: number,
  pleskBypass: boolean,
  pleskTrust: boolean,
  tuning: AuditPageTuning,
  screenshotBudget?: { taken: number; max: number }
): Promise<{
  issues: ScanIssue[];
  contrastFalsePositivesSuppressed: number;
  consentBannerFindingsExcluded: number;
}> {
  const issues: ScanIssue[] = [];
  let contrastFalsePositivesSuppressed = 0;
  let consentBannerFindingsExcluded = 0;

  for (const [vpIdx, vp] of viewports.entries()) {
    const contrastSuppressedBeforeVp = contrastFalsePositivesSuppressed;
    await withDestroyedContextRetry(page, log, `Viewport “${vp.name}” audit`, async () => {
      log({
        phase: "viewport",
        message: `Viewport “${vp.name}” ${vp.width}×${vp.height} — resizing and reloading…`,
        at: new Date().toISOString(),
        detail: { viewport: vp.name, page: page.url() },
      });
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page
        .reload({ waitUntil: navWait, timeout: reloadTimeoutMs })
        .catch(() => {
          log({
            phase: "viewport",
            message: `Reload timed out or failed at ${vp.name}; continuing with current DOM.`,
            at: new Date().toISOString(),
          });
        });
      await settleMainFrame(page, { quietMs: 600, maxMs: 8_000, waitUntil: navWait });
      await dismissPleskInterstitialIfPresent(page, log, {
        enabled: pleskBypass,
        trustCheckbox: pleskTrust,
      });
      await dismissConsentBannerIfPresent(page, log);
      await settleMainFrame(page, { quietMs: 500, maxMs: 5_000, waitUntil: navWait });

      log({
        phase: "axe",
        message: `Running axe-core (WCAG 2.x tags) on ${vp.name}…`,
        at: new Date().toISOString(),
      });
      const axeTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
      if (tuning.wcagConformanceScope === "A+AA+AAA") {
        axeTags.push("wcag2aaa", "wcag21aaa", "wcag22aaa");
      }
      if (tuning.axeIncludeBestPractice === true) {
        axeTags.push("best-practice");
      }
      const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();

      log({
        phase: "axe",
        message: `axe finished for ${vp.name}: ${axe.violations.length} rule(s) with violations, ${axe.incomplete?.length ?? 0} incomplete (needs review).`,
        at: new Date().toISOString(),
        detail: { violations: axe.violations.length, incomplete: axe.incomplete?.length ?? 0 },
      });

      for (const v of axe.violations) {
        for (const node of v.nodes) {
          const wcag = mapAxeRuleToWcag(v.id) ?? "4.1.2";
          const selector = node.target.join(" >> ");
          let screenshotBase64: string | undefined;
          const canShot =
            wantScreenshots &&
            node.target.length &&
            (!screenshotBudget || screenshotBudget.taken < screenshotBudget.max);
          if (canShot) {
            try {
              const el = page.locator(selector);
              if ((await el.count()) > 0) {
                screenshotBase64 = (await el.first().screenshot({ type: "jpeg", quality: 60 })).toString(
                  "base64"
                );
                if (screenshotBudget && screenshotBase64) screenshotBudget.taken += 1;
              }
            } catch {
              /* optional */
            }
          }

          const isContrastRule =
            v.id === "color-contrast" || v.id === "color-contrast-enhanced";
          let status: ScanIssue["status"] = "fail";
          let actualBehavior = `${v.help} (${v.description})`;
          let recommendedFix = v.helpUrl ? `See ${v.helpUrl}` : "Remediate per Understanding WCAG 2.2.";

          if (isContrastRule && selector) {
            const axeSample = extractAxeContrastData(node);
            const triage = await triageColorContrastFinding(page, selector, v.id, axeSample);
            if (triage.likelyFalsePositive) {
              contrastFalsePositivesSuppressed += 1;
              continue;
            }
            actualBehavior = `${actualBehavior} ${triage.note}`;
            if (!triage.recheck?.passesAa) {
              recommendedFix =
                (v.helpUrl ? `See ${v.helpUrl}. ` : "") +
                "Confirm foreground/background colors and states (hover/focus) meet 4.5:1 (3:1 for large text).";
            }
          }

          const axeSnippet = node.html?.slice(0, 800);
          const consentHit =
            isConsentBannerFinding({
              selector,
              elementHtmlSnippet: axeSnippet,
              actualBehavior,
              axeRuleId: v.id,
            }) ||
            (selector ? await elementInsideConsentBanner(page, selector) : false);
          if (consentHit) {
            consentBannerFindingsExcluded += 1;
            continue;
          }

          issues.push({
            id: uuidv4(),
            status,
            source: "axe",
            pageUrl: page.url(),
            viewport: vp.name,
            wcagCriterion: wcag,
            level: levelForCriterion(wcag),
            impact: axeImpact(v.impact),
            selector,
            elementHtmlSnippet: axeSnippet,
            screenshotBase64,
            reproductionSteps: [
              `Open ${page.url()} at ${vp.name} (${vp.width}x${vp.height}).`,
              `Locate: ${selector}`,
            ],
            expectedBehavior: "Component meets the mapped WCAG success criterion.",
            actualBehavior,
            recommendedFix,
            autoFixAvailable: false,
            humanReviewRequired: true,
            axeRuleId: v.id,
          });
        }
      }

      const suppressedThisViewport =
        contrastFalsePositivesSuppressed - contrastSuppressedBeforeVp;
      if (suppressedThisViewport > 0) {
        log({
          phase: "axe",
          message: `${vp.name}: suppressed ${suppressedThisViewport} axe contrast flag(s) — re-check at painted pixels passed WCAG AA.`,
          at: new Date().toISOString(),
        });
      }

      log({
        phase: "custom",
        message: `Running custom WCAG heuristics on ${vp.name}…`,
        at: new Date().toISOString(),
      });
      const customs = await runCustomChecks(page, {
        includeWcagPrincipleChecklists: tuning.includeWcagPrincipleChecklists,
        includeWcag22NewStubs: tuning.includeWcag22NewStubs,
        wcagConformanceScope: tuning.wcagConformanceScope,
        emitRegistryStubs: vpIdx === 0,
      });
      log({
        phase: "custom",
        message: `Custom checks on ${vp.name}: ${customs.length} finding(s).`,
        at: new Date().toISOString(),
      });

      // Heavy packs once per page (first viewport only) — keep QUICK lean
      let deepFindings: Awaited<ReturnType<typeof runInternalDeepPacks>> = [];
      if (tuning.deepAuditPacks === true && vpIdx === 0) {
        log({
          phase: "custom",
          message: `Running INTERNAL_DEEP packs (IBM, Lighthouse, Alfa, HTMLCS, a11y-tree, interaction, PDF, contrast, media, spacing, mobile…)…`,
          at: new Date().toISOString(),
        });
        deepFindings = await runInternalDeepPacks(page, (message, detail) => {
          log({
            phase: "custom",
            message,
            at: new Date().toISOString(),
            detail,
          });
        });
        log({
          phase: "custom",
          message: `INTERNAL_DEEP packs: ${deepFindings.length} finding(s).`,
          at: new Date().toISOString(),
        });
      }

      for (const c of [...customs, ...deepFindings]) {
        const scanSource = c.scanSource ?? "custom";
        const status = c.issueStatus ?? (scanSource === "manual_template" ? "needs_review" : "warning");
        const defaultSteps =
          scanSource === "manual_template"
            ? [`Open ${page.url()} at ${vp.name} (${vp.width}×${vp.height}).`, "Complete the verification steps for this success criterion."]
            : [`Render ${page.url()}`, "Review flagged selector in accessibility tree and visually."];
        const lead = `Open ${page.url()} at ${vp.name} (${vp.width}×${vp.height}).`;
        let repro = c.reproductionSteps?.length ? [...c.reproductionSteps] : defaultSteps;
        if (scanSource === "manual_template" && repro.length && !repro.some((s) => s.includes(page.url()))) {
          repro = [lead, ...repro];
        }
        if (scanSource !== "manual_template") {
          const consentHit =
            isConsentBannerFinding({
              selector: c.selector,
              elementHtmlSnippet: c.html,
              actualBehavior: c.description,
              customRuleId: c.ruleId,
            }) ||
            isCmpHelperIframeHtml(c.html ?? "") ||
            (c.selector ? await elementInsideConsentBanner(page, c.selector) : false);
          if (consentHit) {
            consentBannerFindingsExcluded += 1;
            continue;
          }
        }
        issues.push({
          id: uuidv4(),
          status,
          source: scanSource,
          pageUrl: page.url(),
          viewport: vp.name,
          wcagCriterion: c.wcag,
          level: levelForCriterion(c.wcag),
          impact: c.severity,
          selector: c.selector,
          elementHtmlSnippet: c.html,
          reproductionSteps: repro,
          expectedBehavior: "Criterion satisfied for this content pattern.",
          actualBehavior: c.description,
          recommendedFix:
            scanSource === "manual_template"
              ? "Document evidence per Understanding WCAG 2.2; treat as conformance gap until verified."
              : c.thirdParty
                ? "Third-party embed was not audited in-process; obtain vendor accessibility evidence and test with AT."
                : "Validate with manual test procedure; false positives are possible.",
          autoFixAvailable: false,
          humanReviewRequired: true,
          thirdParty: c.thirdParty === true ? true : undefined,
          customRuleId: c.ruleId,
        });
      }
    });
  }

  log({
    phase: "reflow",
    message: `Reflow pass at ${REFLOW_VIEWPORT.width}px width…`,
    at: new Date().toISOString(),
  });
  const reflow = await withDestroyedContextRetry(page, log, "Reflow measurement", async () => {
    await page.setViewportSize({ width: REFLOW_VIEWPORT.width, height: REFLOW_VIEWPORT.height });
    await page.reload({ waitUntil: navWait, timeout: reloadTimeoutMs }).catch(() => {});
    await settleMainFrame(page, { quietMs: 600, maxMs: 8_000, waitUntil: navWait });
    await dismissPleskInterstitialIfPresent(page, log, {
      enabled: pleskBypass,
      trustCheckbox: pleskTrust,
    });
    await dismissConsentBannerIfPresent(page, log);
    await settleMainFrame(page, { quietMs: 500, maxMs: 5_000, waitUntil: navWait });
    return measureReflow(page);
  });
  log({
    phase: "reflow",
    message: `Reflow measurement done (horizontal overflow ≈ ${reflow.horizontalOverflowCssPx}px).`,
    at: new Date().toISOString(),
  });
  if (reflow.horizontalOverflowCssPx > 8) {
    issues.push({
      id: uuidv4(),
      status: "warning",
      source: "custom",
      pageUrl: page.url(),
      viewport: REFLOW_VIEWPORT.name,
      wcagCriterion: reflow.wcag,
      level: "AA",
      impact: "moderate",
      reproductionSteps: [
        `Resize viewport to ${REFLOW_VIEWPORT.width}px width.`,
        "Check for horizontal scrolling of vertically scrolling content.",
      ],
      expectedBehavior: "No loss of information/functionality; no two-dimensional scroll except essential 2D regions.",
      actualBehavior: `Approximate horizontal overflow: ${reflow.horizontalOverflowCssPx}px. ${reflow.note}`,
      recommendedFix: "Review reflow, grid/flex usage, fixed widths, and exceptions (maps, data tables, etc.).",
      autoFixAvailable: false,
      humanReviewRequired: true,
      customRuleId: "custom-reflow-overflow",
    });
  }

  if (consentBannerFindingsExcluded > 0) {
    log({
      phase: "custom",
      message: `Excluded ${consentBannerFindingsExcluded} consent-management / cookie-banner finding(s) from automated results (out of scope for scoring).`,
      at: new Date().toISOString(),
    });
  }

  return { issues, contrastFalsePositivesSuppressed, consentBannerFindingsExcluded };
}

async function capturePageEvidence(
  page: Page,
  maxDom: number,
  log?: ScanProgressFn
): Promise<{
  accessibilityTreePreview?: string;
  domSnapshotPreview: string;
  snapshotsTruncated: boolean;
  networkRows: { url: string; resourceType: string; thirdParty: boolean }[];
}> {
  const run = async () => {
    let accessibilityTreePreview: string | undefined;
    try {
      const client = await page.context().newCDPSession(page);
      try {
        await client.send("Accessibility.enable").catch(() => {});
        const tree = (await client.send("Accessibility.getFullAXTree", {})) as {
          nodes?: unknown[];
        };
        // Connected sample (includes ignored bridges) — blind slice orphans childIds.
        const sampled = sampleCdpAxNodesForStorage(tree.nodes ?? [], 2000);
        accessibilityTreePreview = JSON.stringify(sampled).slice(0, 200_000);
      } finally {
        await client.detach().catch(() => {});
      }
    } catch {
      accessibilityTreePreview = undefined;
    }

    const domSnapshotPreview = (await page.content()).slice(0, maxDom);

    const resourceRows = await page.evaluate(() => {
      const entries = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
      return entries.slice(0, 400).map((e) => ({
        url: e.name,
        resourceType: e.initiatorType || "other",
        thirdParty: false,
      }));
    });

    return {
      accessibilityTreePreview,
      domSnapshotPreview,
      snapshotsTruncated: domSnapshotPreview.length >= maxDom,
      networkRows: resourceRows,
    };
  };

  if (!log) return run();
  return withDestroyedContextRetry(page, log, "Evidence capture", async () => {
    await settleMainFrame(page, { quietMs: 400, maxMs: 4_000 });
    return run();
  });
}

async function runScanSinglePage(browser: Browser, opts: ScanOptions): Promise<ScanReport> {
  const scanId = uuidv4();
  const startedAt = new Date().toISOString();
  const viewports = opts.viewports?.length ? opts.viewports : DEFAULT_VIEWPORTS;
  const issues: ScanIssue[] = [];
  const consoleErrors: { message: string; type?: string }[] = [];
  const log = createProgressLogger(opts.onProgress);
  const wantScreenshots = opts.captureScreenshots === true;
  const screenshotBudget =
    wantScreenshots && typeof opts.maxScreenshotIssues === "number" && opts.maxScreenshotIssues > 0
      ? { taken: 0, max: Math.min(200, Math.floor(opts.maxScreenshotIssues)) }
      : wantScreenshots
        ? { taken: 0, max: 80 }
        : undefined;

  const navWait = opts.navigationWaitUntil ?? DEFAULT_NAV_WAIT;
  const navTimeoutMs = opts.navigationTimeoutMs ?? DEFAULT_NAV_TIMEOUT_MS;
  const reloadTimeoutMs = opts.reloadTimeoutMs ?? DEFAULT_RELOAD_TIMEOUT_MS;
  const envUa = typeof process.env.SCAN_DEFAULT_USER_AGENT === "string" ? process.env.SCAN_DEFAULT_USER_AGENT : "";
  const userAgent = (opts.userAgent && opts.userAgent.trim()) || envUa.trim() || undefined;
  const extraHeaders = normalizeHeaders(opts.extraHeaders as Record<string, unknown> | undefined);
  const pleskBypass = opts.pleskInterstitialBypass !== false;
  const pleskTrust = opts.pleskTrustTechnicalDomain !== false;

  log({
    phase: "init",
    message: "Launching browser context…",
    at: new Date().toISOString(),
    detail: {
      scanId,
      navWait,
      navTimeoutMs,
      screenshots: wantScreenshots,
      screenshotCap: screenshotBudget?.max,
      hasExtraHeaders: Boolean(extraHeaders),
      userAgentOverride: Boolean(userAgent),
      crawlSite: false,
    },
  });

  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    reducedMotion: "no-preference",
    ...(userAgent ? { userAgent } : {}),
  });
  await installEvaluateNameShim(context);

  if (extraHeaders) {
    await context.setExtraHTTPHeaders(extraHeaders);
  }

  context.on("console", (msg) => {
    const type = msg.type();
    if (type === "error") {
      consoleErrors.push({ message: msg.text(), type });
    }
  });

  const page = await context.newPage();
  const maxDom = opts.maxDomChars ?? 120_000;

  log({
    phase: "navigate",
    message: `Loading ${opts.url} (wait: ${navWait}, timeout ${navTimeoutMs / 1000}s)…`,
    at: new Date().toISOString(),
  });

  try {
    await page.goto(opts.url, { waitUntil: navWait, timeout: navTimeoutMs });
    await settleMainFrame(page, { quietMs: 700, maxMs: 10_000, waitUntil: navWait });
    log({
      phase: "navigate",
      message: `Document loaded: ${page.url()}`,
      at: new Date().toISOString(),
      detail: { finalUrl: page.url() },
    });
    await dismissPleskInterstitialIfPresent(page, log, {
      enabled: pleskBypass,
      trustCheckbox: pleskTrust,
    });
    await dismissConsentBannerIfPresent(page, log);
    await settleMainFrame(page, { quietMs: 500, maxMs: 6_000, waitUntil: navWait });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const hint = navigationFailureHint(msg);
    issues.push({
      id: uuidv4(),
      status: "fail",
      source: "playwright",
      pageUrl: opts.url,
      wcagCriterion: "4.1.2",
      level: "A",
      impact: "critical",
      reproductionSteps: [`Navigate to ${opts.url}`],
      expectedBehavior: "Page loads successfully for evaluation.",
      actualBehavior: `Navigation failed: ${msg}`,
      recommendedFix:
        "Ensure the scanner can reach the URL (DNS, TLS, redirects). If a CDN/WAF blocks automated browsers, allowlist the scanner IP, send an agreed custom header via `extraHeaders` in the scan request, or use a less restrictive wait strategy." +
        hint,
      autoFixAvailable: false,
      humanReviewRequired: true,
    });
    const completedAt = new Date().toISOString();
    log({ phase: "error", message: `Navigation failed: ${msg}`, at: completedAt });
    await context.close();
    return {
      scanId,
      startedAt,
      completedAt,
      targetUrl: opts.url,
      defaultConformanceTarget: DEFAULT_CONFORMANCE_TARGET,
      viewports,
      issues,
      criterionResults: initialCriterionResults(),
      consoleErrors,
      networkSummary: [],
      disclaimer: DISCLAIMER,
    };
  }

  const pageOrigin = new URL(page.url()).origin;

  let contrastFalsePositivesSuppressed = 0;
  let consentBannerFindingsExcluded = 0;
  try {
    const audit = await withDestroyedContextRetry(page, log, "Page audit", () =>
      auditLoadedPage(
        page,
        log,
        viewports,
        wantScreenshots,
        navWait,
        reloadTimeoutMs,
        pleskBypass,
        pleskTrust,
        {
          axeIncludeBestPractice: opts.axeIncludeBestPractice,
          deepAuditPacks: opts.deepAuditPacks,
          includeWcagPrincipleChecklists: opts.includeWcagPrincipleChecklists,
          includeWcag22NewStubs: opts.includeWcag22NewStubs,
          wcagConformanceScope: opts.wcagConformanceScope,
        },
        screenshotBudget
      )
    );
    issues.push(...audit.issues);
    contrastFalsePositivesSuppressed = audit.contrastFalsePositivesSuppressed;
    consentBannerFindingsExcluded = audit.consentBannerFindingsExcluded;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (isDestroyedExecutionContextError(e)) {
      issues.push(playwrightInterruptedIssue(page.url() || opts.url, msg));
      log({ phase: "error", message: `Audit interrupted after retry: ${msg}`, at: new Date().toISOString() });
    } else {
      throw e;
    }
  }

  log({
    phase: "evidence",
    message: "Capturing accessibility tree sample, DOM preview, and network resource list…",
    at: new Date().toISOString(),
  });

  const ev = await capturePageEvidence(page, maxDom, log).catch(async (e) => {
    const msg = e instanceof Error ? e.message : String(e);
    log({
      phase: "evidence",
      message: `Evidence capture skipped after navigation: ${msg}`,
      at: new Date().toISOString(),
    });
    return {
      accessibilityTreePreview: undefined,
      domSnapshotPreview: "",
      snapshotsTruncated: false,
      networkRows: [] as { url: string; resourceType: string; thirdParty: boolean }[],
    };
  });
  const thirdPartyMarked = dedupeNetwork(ev.networkRows).map((n) => ({
    ...n,
    thirdParty: !n.url.startsWith(pageOrigin),
  }));

  const completedAt = new Date().toISOString();

  log({
    phase: "complete",
    message: `Scan finished: ${issues.length} issue row(s); merging criterion results.`,
    at: completedAt,
    detail: { issueCount: issues.length },
  });

  const dedupedIssues = dedupeCrossViewportIssues(issues);
  const criterionResults = mergeCriterionResults(initialCriterionResults(), dedupedIssues);

  await context.close();

  return {
    scanId,
    startedAt,
    completedAt,
    targetUrl: opts.url,
    defaultConformanceTarget: DEFAULT_CONFORMANCE_TARGET,
    viewports: [...viewports, REFLOW_VIEWPORT],
    issues: dedupedIssues,
    criterionResults,
    consoleErrors: consoleErrors.slice(0, 200),
    networkSummary: thirdPartyMarked.slice(0, 500),
    accessibilityTreePreview: ev.accessibilityTreePreview,
    domSnapshotPreview: ev.domSnapshotPreview,
    snapshotsTruncated: ev.snapshotsTruncated,
    disclaimer: DISCLAIMER,
    contrastFalsePositivesSuppressed:
      contrastFalsePositivesSuppressed > 0 ? contrastFalsePositivesSuppressed : undefined,
    consentBannerFindingsExcluded:
      consentBannerFindingsExcluded > 0 ? consentBannerFindingsExcluded : undefined,
  };
}

async function runSiteCrawlScan(browser: Browser, opts: ScanOptions): Promise<ScanReport> {
  const scanId = uuidv4();
  const startedAt = new Date().toISOString();
  const viewports = opts.viewports?.length ? opts.viewports : DEFAULT_VIEWPORTS;
  const allIssues: ScanIssue[] = [];
  let totalContrastSuppressed = 0;
  let totalConsentExcluded = 0;
  const consoleErrors: { message: string; type?: string }[] = [];
  const log = createProgressLogger(opts.onProgress);
  const wantScreenshots = opts.captureScreenshots === true;
  const screenshotBudget =
    wantScreenshots && typeof opts.maxScreenshotIssues === "number" && opts.maxScreenshotIssues > 0
      ? { taken: 0, max: Math.min(200, Math.floor(opts.maxScreenshotIssues)) }
      : wantScreenshots
        ? { taken: 0, max: 80 }
        : undefined;
  const maxPages = clampInt(opts.maxPages ?? 150, 1, 500);
  const budget = sitemapDiscoveryBudget(maxPages);
  const maxQueue = budget.maxQueue;
  const maxSitemapDocuments = clampInt(
    opts.maxSitemapDocuments ?? budget.maxSitemapDocuments,
    1,
    200
  );
  const followInPageLinks = opts.followInPageLinks === true;
  const samplePerPattern = clampInt(opts.crawlSamplePerDuplicatePattern ?? 1, 1, 20);
  const preferHighValue = opts.preferHighValuePages !== false;
  const settleQuietMs = clampInt(
    opts.settleQuietMs ?? (maxPages <= 5 ? 350 : 700),
    100,
    5_000
  );
  const settleMaxMs = clampInt(
    opts.settleMaxMs ?? (maxPages <= 5 ? 5_000 : 10_000),
    500,
    60_000
  );

  const navWait = opts.navigationWaitUntil ?? DEFAULT_NAV_WAIT;
  const navTimeoutMs = opts.navigationTimeoutMs ?? DEFAULT_NAV_TIMEOUT_MS;
  const reloadTimeoutMs = opts.reloadTimeoutMs ?? DEFAULT_RELOAD_TIMEOUT_MS;
  const envUa = typeof process.env.SCAN_DEFAULT_USER_AGENT === "string" ? process.env.SCAN_DEFAULT_USER_AGENT : "";
  const userAgent = (opts.userAgent && opts.userAgent.trim()) || envUa.trim() || undefined;
  const extraHeaders = normalizeHeaders(opts.extraHeaders as Record<string, unknown> | undefined);
  const pleskBypass = opts.pleskInterstitialBypass !== false;
  const pleskTrust = opts.pleskTrustTechnicalDomain !== false;
  const maxDom = opts.maxDomChars ?? 120_000;

  const seedNorm = normalizePageUrl(opts.url);
  if (!seedNorm) {
    const completedAt = new Date().toISOString();
    const badIssues: ScanIssue[] = [
      {
        id: uuidv4(),
        status: "fail",
        source: "playwright",
        pageUrl: opts.url,
        wcagCriterion: "4.1.2",
        level: "A",
        impact: "critical",
        reproductionSteps: ["Provide a valid http(s) URL."],
        expectedBehavior: "Seed URL parses for crawling.",
        actualBehavior: "Invalid seed URL.",
        recommendedFix: "Use an absolute http(s) URL (e.g. https://example.com/).",
        autoFixAvailable: false,
        humanReviewRequired: true,
      },
    ];
    return {
      scanId,
      startedAt,
      completedAt,
      targetUrl: opts.url,
      defaultConformanceTarget: DEFAULT_CONFORMANCE_TARGET,
      viewports: [...viewports, REFLOW_VIEWPORT],
      issues: badIssues,
      criterionResults: mergeCriterionResults(initialCriterionResults(), badIssues),
      consoleErrors: [],
      networkSummary: [],
      disclaimer: DISCLAIMER,
      crawlSummary: {
        seedUrl: opts.url,
        sitemapUrlsFound: 0,
        pagesScanned: 0,
        sitemapDocumentsFetched: 0,
        reachedPage: false,
        queueCap: maxQueue,
      },
    };
  }

  log({
    phase: "init",
    message: "Launching browser context (site crawl mode)…",
    at: new Date().toISOString(),
    detail: {
      scanId,
      navWait,
      maxPages,
      maxQueue,
      screenshots: wantScreenshots,
      hasExtraHeaders: Boolean(extraHeaders),
      userAgentOverride: Boolean(userAgent),
      crawlSite: true,
      followInPageLinks,
      crawlSamplePerDuplicatePattern: samplePerPattern,
    },
  });

  log({
    phase: "crawl",
    message: `Discovering URLs from robots.txt and sitemaps (same origin; up to ${maxSitemapDocuments} sitemap doc(s), audit cap ${maxPages})…`,
    at: new Date().toISOString(),
  });

  const sm = await discoverUrlsFromSitemaps({
    seedUrl: seedNorm,
    maxPageUrls: Math.min(maxQueue, budget.maxPageUrls),
    maxSitemapDocuments,
    requestHeaders: extraHeaders,
    userAgent,
  });

  log({
    phase: "crawl",
    message: `Sitemap pass: ${sm.pageUrls.length} URL(s) after junk filter, ${sm.sitemapDocumentsFetched} sitemap document(s) fetched.`,
    at: new Date().toISOString(),
    detail: {
      sitemapUrlsFound: sm.pageUrls.length,
      sitemapDocumentsFetched: sm.sitemapDocumentsFetched,
    },
  });

  let sampled = applyRepresentativeSampling(sm.pageUrls, { perDuplicatePattern: samplePerPattern });
  if (preferHighValue) {
    sampled = prioritizeHighValueUrls(sampled, seedNorm);
  }
  // Stop discovery expansion once we have enough candidates for the audit budget.
  if (sampled.length > maxPages * 2) {
    sampled = sampled.slice(0, Math.max(maxPages * 2, maxPages));
  }

  log({
    phase: "crawl",
    message: `Representative sampling: ${sampled.length} URL(s) queued for up to ${maxPages} page audit(s) (cap ${samplePerPattern} per product/event/blog-style pattern). In-page link following: ${followInPageLinks ? "on" : "off"}.`,
    at: new Date().toISOString(),
    detail: {
      urlsAfterSampling: sampled.length,
      followInPageLinks,
      maxPages,
    },
  });

  const queue: string[] = [];
  const scheduled = new Set<string>();
  /** Same-origin links observed in-page / nav (for INTERNAL_DEEP coverage gaps). */
  const discoveredNavLinks = new Set<string>();

  const schedule = (raw: string) => {
    let c = canonicalAuditUrl(raw);
    if (!c) {
      const n = normalizePageUrl(raw);
      if (n && !shouldRejectAuditUrl(n)) c = n;
    }
    if (!c || !sameOrigin(c, seedNorm) || !isLikelyHtmlDocumentUrl(c)) return;
    if (scheduled.size >= maxQueue) return;
    // Without in-page expansion, keep a small spare queue for nav failures — then stop.
    if (!followInPageLinks && scheduled.size >= Math.min(maxQueue, Math.max(maxPages * 2, maxPages + 2))) {
      return;
    }
    if (scheduled.has(c)) return;
    scheduled.add(c);
    queue.push(c);
  };

  // Always audit the seed first when present.
  schedule(seedNorm);
  if (sampled.length) {
    for (const u of sampled) schedule(u);
  }

  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    reducedMotion: "no-preference",
    ...(userAgent ? { userAgent } : {}),
  });
  await installEvaluateNameShim(context);

  if (extraHeaders) {
    await context.setExtraHTTPHeaders(extraHeaders);
  }

  context.on("console", (msg) => {
    const type = msg.type();
    if (type === "error") {
      consoleErrors.push({ message: msg.text(), type });
    }
  });

  const page = await context.newPage();
  const finished = new Set<string>();
  const allNetwork: ScanReport["networkSummary"] = [];
  const netSeen = new Set<string>();
  const originStr = new URL(seedNorm).origin;
  let reachedPage = false;

  while (queue.length > 0 && finished.size < maxPages) {
    const target = queue.shift()!;
    const targetNorm = normalizePageUrl(target);
    if (!targetNorm) continue;

    log({
      phase: "navigate",
      message: `Scanning page ${finished.size + 1} of ${maxPages}: ${targetNorm}`,
      at: new Date().toISOString(),
      detail: { queueLeft: queue.length, pageIndex: finished.size + 1, maxPages },
    });

    try {
      await page.goto(targetNorm, { waitUntil: navWait, timeout: navTimeoutMs });
      await settleMainFrame(page, { quietMs: settleQuietMs, maxMs: settleMaxMs, waitUntil: navWait });
      await dismissPleskInterstitialIfPresent(page, log, {
        enabled: pleskBypass,
        trustCheckbox: pleskTrust,
      });
      await dismissConsentBannerIfPresent(page, log);
      await settleMainFrame(page, {
        quietMs: Math.min(settleQuietMs, 500),
        maxMs: Math.min(settleMaxMs, maxPages <= 5 ? 4_000 : 6_000),
        waitUntil: navWait,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const hint = navigationFailureHint(msg);
      allIssues.push({
        id: uuidv4(),
        status: "fail",
        source: "playwright",
        pageUrl: targetNorm,
        wcagCriterion: "4.1.2",
        level: "A",
        impact: "critical",
        reproductionSteps: [`Navigate to ${targetNorm}`],
        expectedBehavior: "Page loads successfully for evaluation.",
        actualBehavior: `Navigation failed: ${msg}`,
        recommendedFix:
          "Ensure the scanner can reach the URL (DNS, TLS, redirects). If a CDN/WAF blocks automated browsers, allowlist the scanner IP, send an agreed custom header via `extraHeaders` in the scan request, or use a less restrictive wait strategy." +
          hint,
        autoFixAvailable: false,
        humanReviewRequired: true,
      });
      log({ phase: "error", message: `Navigation failed for ${targetNorm}: ${msg}`, at: new Date().toISOString() });
      continue;
    }

    const landed =
      canonicalAuditUrl(page.url()) ||
      normalizePageUrl(page.url());
    if (!landed || !sameOrigin(landed, seedNorm)) {
      log({
        phase: "crawl",
        message: `Skipped off-origin redirect: ${page.url()}`,
        at: new Date().toISOString(),
      });
      continue;
    }
    if (finished.has(landed)) {
      continue;
    }

    reachedPage = true;

    log({
      phase: "navigate",
      message: `Auditing: ${landed}`,
      at: new Date().toISOString(),
    });

    try {
      const slice = await withDestroyedContextRetry(page, log, `Audit ${landed}`, () =>
        auditLoadedPage(
          page,
          log,
          viewports,
          wantScreenshots,
          navWait,
          reloadTimeoutMs,
          pleskBypass,
          pleskTrust,
          {
            axeIncludeBestPractice: opts.axeIncludeBestPractice,
            deepAuditPacks: opts.deepAuditPacks,
            includeWcagPrincipleChecklists: opts.includeWcagPrincipleChecklists,
            includeWcag22NewStubs: opts.includeWcag22NewStubs,
            wcagConformanceScope: opts.wcagConformanceScope,
          },
          screenshotBudget
        )
      );
      allIssues.push(...slice.issues);
      totalContrastSuppressed += slice.contrastFalsePositivesSuppressed;
      totalConsentExcluded += slice.consentBannerFindingsExcluded;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (isDestroyedExecutionContextError(e)) {
        allIssues.push(playwrightInterruptedIssue(landed, msg));
        log({
          phase: "error",
          message: `Audit interrupted for ${landed} after retry — continuing crawl: ${msg}`,
          at: new Date().toISOString(),
        });
        finished.add(landed);
        continue;
      }
      throw e;
    }

    try {
      const resourceRows = await withDestroyedContextRetry(page, log, `Network sample ${landed}`, async () => {
        await settleMainFrame(page, { quietMs: 300, maxMs: 3_000 });
        return page.evaluate(() => {
          const entries = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
          return entries.slice(0, 400).map((e) => ({
            url: e.name,
            resourceType: e.initiatorType || "other",
            thirdParty: false,
          }));
        });
      });
      for (const r of dedupeNetwork(resourceRows)) {
        if (netSeen.has(r.url)) continue;
        netSeen.add(r.url);
        allNetwork.push({
          ...r,
          thirdParty: !r.url.startsWith(originStr),
        });
      }
    } catch (e) {
      log({
        phase: "crawl",
        message: `Network sample skipped for ${landed}: ${e instanceof Error ? e.message : String(e)}`,
        at: new Date().toISOString(),
      });
    }

    if (followInPageLinks || opts.deepAuditPacks === true) {
      try {
        const links = await withDestroyedContextRetry(page, log, `Link discovery ${landed}`, () =>
          collectNavigableSameOriginLinks(page, originStr)
        );
        for (const link of links) {
          discoveredNavLinks.add(link);
          if (followInPageLinks) schedule(link);
        }
        // Prefer header/nav/footer anchors as coverage-gap candidates
        const navOnly = await page
          .evaluate((org: string) => {
            const out: string[] = [];
            const seen = new Set<string>();
            let originUrl: string;
            try {
              originUrl = new URL(org).origin;
            } catch {
              return out;
            }
            const roots = document.querySelectorAll(
              "nav, header, footer, [role='navigation'], [role='banner'], [role='contentinfo']"
            );
            for (const root of Array.from(roots)) {
              for (const a of Array.from(root.querySelectorAll("a[href]"))) {
                const href = a.getAttribute("href");
                if (!href) continue;
                try {
                  const u = new URL(href, location.href);
                  u.hash = "";
                  if (u.origin !== originUrl) continue;
                  if (seen.has(u.href)) continue;
                  seen.add(u.href);
                  out.push(u.href);
                } catch {
                  /* ignore */
                }
              }
            }
            return out;
          }, originStr)
          .catch(() => [] as string[]);
        for (const n of navOnly) {
          const norm = normalizePageUrl(n);
          if (norm && isLikelyHtmlDocumentUrl(norm) && !shouldRejectAuditUrl(norm)) {
            discoveredNavLinks.add(norm);
          }
        }
      } catch (e) {
        log({
          phase: "crawl",
          message: `In-page link discovery skipped for ${landed}: ${e instanceof Error ? e.message : String(e)}`,
          at: new Date().toISOString(),
        });
      }
    }

    finished.add(landed);
  }

  let accessibilityTreePreview: string | undefined;
  let domSnapshotPreview: string | undefined;
  let snapshotsTruncated = false;

  if (reachedPage) {
    log({
      phase: "evidence",
      message: "Capturing accessibility tree sample, DOM preview, and merged network list (last page)…",
      at: new Date().toISOString(),
    });
    const ev = await capturePageEvidence(page, maxDom, log).catch(() => ({
      accessibilityTreePreview: undefined,
      domSnapshotPreview: "",
      snapshotsTruncated: false,
      networkRows: [] as { url: string; resourceType: string; thirdParty: boolean }[],
    }));
    accessibilityTreePreview = ev.accessibilityTreePreview;
    domSnapshotPreview = ev.domSnapshotPreview;
    snapshotsTruncated = ev.snapshotsTruncated;
  }

  const thirdPartyMarked = dedupeNetwork(allNetwork).map((n) => ({
    ...n,
    thirdParty: !n.url.startsWith(originStr),
  }));

  const completedAt = new Date().toISOString();

  log({
    phase: "complete",
    message: `Site crawl finished: ${finished.size} page(s) audited, ${allIssues.length} issue row(s).`,
    at: completedAt,
    detail: { pagesScanned: finished.size, issueCount: allIssues.length },
  });

  let unscannedHighValueLinks: string[] | undefined;
  if (opts.deepAuditPacks === true && discoveredNavLinks.size > 0) {
    const gaps = findCoverageGaps([...finished], [...discoveredNavLinks], {
      seedUrl: seedNorm,
      maxGaps: 15,
      minScore: 150,
      scoreFn: highValuePageScore,
    });
    // Also consider sitemap URLs not scanned
    const sitemapGaps = findCoverageGaps([...finished], sm.pageUrls, {
      seedUrl: seedNorm,
      maxGaps: 10,
      minScore: 180,
      scoreFn: highValuePageScore,
    });
    const merged = new Map<string, (typeof gaps)[number]>();
    for (const g of [...gaps, ...sitemapGaps]) {
      if (!merged.has(g.url)) merged.set(g.url, g);
    }
    const list = [...merged.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, 15);
    unscannedHighValueLinks = list.map((g) => g.url);
    if (list.length > 0) {
      allIssues.push({
        id: uuidv4(),
        status: "needs_review",
        source: "custom",
        pageUrl: seedNorm,
        wcagCriterion: "2.4.1",
        level: "A",
        impact: "minor",
        reproductionSteps: [
          `Review crawl coverage for ${seedNorm}.`,
          "Open unscanned high-value same-origin links listed in the finding.",
        ],
        expectedBehavior: "High-value in-nav / sitemap pages are included in the audited set when page budget allows.",
        actualBehavior: `INTERNAL_DEEP coverage gaps: ${list.length} high-value same-origin link(s) seen in nav/sitemap but not audited (page cap ${maxPages}). Samples: ${list
          .slice(0, 5)
          .map((g) => g.url)
          .join(", ")}${list.length > 5 ? ` (+${list.length - 5} more)` : ""}.`,
        recommendedFix: "Raise maxPages, ensure followInPageLinks, or run a follow-up scan targeting the listed URLs.",
        autoFixAvailable: false,
        humanReviewRequired: true,
        customRuleId: "custom-coverage-gap-unscanned-links",
      });
      log({
        phase: "crawl",
        message: `Coverage gaps: ${list.length} high-value unscanned same-origin link(s).`,
        at: new Date().toISOString(),
        detail: { unscannedHighValueLinks },
      });
    }
  }

  const dedupedIssues = dedupeCrossViewportIssues(allIssues);
  const criterionResults = mergeCriterionResults(initialCriterionResults(), dedupedIssues);

  await context.close();

  return {
    scanId,
    startedAt,
    completedAt,
    targetUrl: seedNorm,
    defaultConformanceTarget: DEFAULT_CONFORMANCE_TARGET,
    viewports: [...viewports, REFLOW_VIEWPORT],
    issues: dedupedIssues,
    criterionResults,
    consoleErrors: consoleErrors.slice(0, 200),
    networkSummary: thirdPartyMarked.slice(0, 500),
    accessibilityTreePreview,
    domSnapshotPreview,
    snapshotsTruncated,
    disclaimer: DISCLAIMER,
    crawlSummary: {
      seedUrl: seedNorm,
      sitemapUrlsFound: sm.pageUrls.length,
      urlsQueuedForAudit: sampled.length,
      pagesScanned: finished.size,
      sitemapDocumentsFetched: sm.sitemapDocumentsFetched,
      reachedPage,
      queueCap: maxQueue,
      followInPageLinks,
      crawlSamplePerDuplicatePattern: samplePerPattern,
      ...(unscannedHighValueLinks?.length
        ? { unscannedHighValueLinks }
        : {}),
    },
    contrastFalsePositivesSuppressed:
      totalContrastSuppressed > 0 ? totalContrastSuppressed : undefined,
    consentBannerFindingsExcluded:
      totalConsentExcluded > 0 ? totalConsentExcluded : undefined,
  };
}

export async function runScan(browser: Browser, opts: ScanOptions): Promise<ScanReport> {
  if (opts.crawlSite !== false) {
    return runSiteCrawlScan(browser, opts);
  }
  return runScanSinglePage(browser, opts);
}

const STATUS_RANK: Record<ScanIssue["status"], number> = {
  fail: 4,
  needs_review: 3,
  warning: 2,
  pass: 1,
  not_applicable: 0,
};

/** Same rule + selector on desktop/tablet/mobile becomes one row with combined viewports. */
function dedupeCrossViewportIssues(issues: ScanIssue[]): ScanIssue[] {
  const key = (i: ScanIssue) =>
    `${i.pageUrl}|${i.wcagCriterion}|${i.axeRuleId ?? i.customRuleId ?? i.source}|${i.selector ?? ""}`;
  const map = new Map<string, ScanIssue>();
  for (const issue of issues) {
    const k = key(issue);
    const prev = map.get(k);
    if (!prev) {
      map.set(k, { ...issue });
      continue;
    }
    const viewports = new Set(
      `${prev.viewport ?? ""}`.split(/,\s*/).filter(Boolean).concat(issue.viewport ? [issue.viewport] : [])
    );
    prev.viewport = [...viewports].join(", ");
    if ((STATUS_RANK[issue.status] ?? 0) > (STATUS_RANK[prev.status] ?? 0)) {
      prev.status = issue.status;
      prev.impact = issue.impact;
      prev.actualBehavior = issue.actualBehavior;
      prev.recommendedFix = issue.recommendedFix;
    }
  }
  return [...map.values()];
}

function dedupeNetwork(rows: ScanReport["networkSummary"]): ScanReport["networkSummary"] {
  const seen = new Set<string>();
  const out: ScanReport["networkSummary"] = [];
  for (const r of rows) {
    if (seen.has(r.url)) continue;
    seen.add(r.url);
    out.push(r);
  }
  return out;
}

function mergeCriterionResults(
  base: CriterionScanResult[],
  issues: ScanIssue[]
): CriterionScanResult[] {
  return mergeCriterionCoverage(base, issues);
}
