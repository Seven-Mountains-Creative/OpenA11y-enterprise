export type WcagLevel = "A" | "AA" | "AAA" | "removed";

export type Principle = "Perceivable" | "Operable" | "Understandable" | "Robust";

export type AutomationLevel = "automatic" | "assisted" | "manual";

export type ConformanceStatus =
  | "pass"
  | "fail"
  | "warning"
  | "not_applicable"
  | "needs_review";

/**
 * Honest per-SC evaluation label for coverage matrices / sales reports.
 * Maps onto `ConformanceStatus` for scoring compatibility.
 */
export type CriterionEvaluationKind =
  | "confirmed_violation"
  | "potential_issue"
  | "manual_review_required"
  | "automated_pass"
  | "not_applicable"
  | "not_tested"
  | "unable_to_evaluate";

export type AutoFixEligibility =
  | "none"
  | "safe_with_verification"
  | "semi_safe_context_required";

export type RiskLevel = "low" | "medium" | "high" | "critical";

export interface TechnologyConcerns {
  html?: string[];
  aria?: string[];
  css?: string[];
  javascript?: string[];
  content?: string[];
}

export interface WcagRuleDefinition {
  id: string;
  name: string;
  level: WcagLevel;
  principle: Principle;
  guideline: string;
  officialSummary: string;
  testMethod: string;
  automationLevel: AutomationLevel;
  requiredEvidence: string[];
  failureExamples: string[];
  suggestedFixes: string[];
  autoFixEligibility: AutoFixEligibility;
  riskLevel: RiskLevel;
  concerns: TechnologyConcerns;
  /** WCAG 2.2 new criteria */
  isWcag22New?: boolean;
  /** Normative note for auditors */
  humanJudgmentRequired: boolean;
  /** Outcomes-oriented prompts for manual/UX review (informative; not a substitute for the normative SC). */
  uxEvaluationFocus: string[];
}

export interface ScanViewport {
  name: string;
  width: number;
  height: number;
}

/** Live scanner status (NDJSON / UI). */
export type ScanPhase =
  | "init"
  | "crawl"
  | "navigate"
  | "viewport"
  | "axe"
  | "custom"
  | "reflow"
  | "evidence"
  | "complete"
  | "error";

/** Populated when the scanner runs multi-page discovery (sitemap + same-origin link crawl). */
export interface SiteCrawlSummary {
  seedUrl: string;
  /** URLs returned from robots.txt / sitemap.xml discovery (same-origin, after junk filter). */
  sitemapUrlsFound: number;
  /** URLs queued after representative de-duplication (product/event/blog patterns). */
  urlsQueuedForAudit?: number;
  /** Pages actually loaded and audited (capped by maxPages). */
  pagesScanned: number;
  /** Sitemap document URLs consulted (may include nested indexes). */
  sitemapDocumentsFetched: number;
  /** Whether any HTML page was reached (false means navigation failed before audit). */
  reachedPage: boolean;
  /** When the queue was trimmed to protect memory/time. */
  queueCap?: number;
  /** Whether same-origin links on each page were enqueued (off by default). */
  followInPageLinks?: boolean;
  /** Max URLs kept per duplicate-heavy path pattern when sampling. */
  crawlSamplePerDuplicatePattern?: number;
  /**
   * INTERNAL_DEEP: high-value same-origin links seen in nav / on-page but not audited
   * (coverage gaps vs scanned set).
   */
  unscannedHighValueLinks?: string[];
}

export interface ScanProgressPayload {
  phase: ScanPhase;
  message: string;
  at: string;
  detail?: Record<string, unknown>;
}

export interface IssueEvidence {
  pageUrl: string;
  viewport?: string;
  wcagCriterion: string;
  level: WcagLevel;
  impact: "minor" | "moderate" | "serious" | "critical";
  selector?: string;
  elementHtmlSnippet?: string;
  screenshotBase64?: string;
  reproductionSteps: string[];
  expectedBehavior: string;
  actualBehavior: string;
  recommendedFix: string;
  autoFixAvailable: boolean;
  humanReviewRequired: boolean;
  thirdParty?: boolean;
  axeRuleId?: string;
  customRuleId?: string;
}

export interface ScanIssue extends IssueEvidence {
  id: string;
  status: ConformanceStatus;
  source: "axe" | "playwright" | "custom" | "manual_template";
}

export interface CriterionScanResult {
  criterionId: string;
  automationLevel: AutomationLevel;
  status: ConformanceStatus;
  /** Explicit evaluation outcome for coverage reporting (never silent omit). */
  evaluationKind: CriterionEvaluationKind;
  /** Short reason shown in coverage matrices. */
  evaluationReason: string;
  issues: ScanIssue[];
  notes?: string;
}

export interface WcagCoverageBucketCounts {
  confirmed_violation: number;
  potential_issue: number;
  manual_review_required: number;
  automated_pass: number;
  not_applicable: number;
  not_tested: number;
  unable_to_evaluate: number;
}

/** Roll-up of every registry SC for a scan (honest automated vs manual posture). */
export interface WcagCoverageMatrix {
  totalCriteria: number;
  /** Excludes removed SCs such as 4.1.1. */
  inScopeCriteria: number;
  buckets: WcagCoverageBucketCounts;
  /** Share of in-scope SCs with automated_pass or confirmed_violation/potential from automation. */
  automatedSignalPercent: number;
  /** Share still needing human/AT evidence (manual_review_required + not_tested). */
  manualOutstandingPercent: number;
  disclaimer: string;
}

export interface ScanReport {
  scanId: string;
  startedAt: string;
  completedAt: string;
  targetUrl: string;
  defaultConformanceTarget: "AA";
  viewports: ScanViewport[];
  issues: ScanIssue[];
  criterionResults: CriterionScanResult[];
  consoleErrors: { message: string; type?: string }[];
  networkSummary: {
    url: string;
    resourceType: string;
    thirdParty: boolean;
  }[];
  /** Truncated serialized accessibility tree for evidence bundles */
  accessibilityTreePreview?: string;
  domSnapshotPreview?: string;
  snapshotsTruncated?: boolean;
  disclaimer: string;
  /** Present when `crawlSite` ran (sitemap + same-origin crawl). */
  crawlSummary?: SiteCrawlSummary;
  /**
   * axe `color-contrast` rows removed after in-page re-check passed WCAG AA
   * (common on Elementor sticky/layered layouts). Not listed in `issues`.
   */
  contrastFalsePositivesSuppressed?: number;
  /**
   * axe/custom rows skipped because the target lived under a consent-management /
   * cookie-banner CMP node (or was a 1×1 helper iframe). Not listed in `issues`.
   */
  consentBannerFindingsExcluded?: number;
}
