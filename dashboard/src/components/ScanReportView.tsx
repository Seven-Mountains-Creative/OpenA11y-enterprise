import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { ScanIssue, ScanReport } from "@global-wcag/shared";
import { getRuleById, wcagUnderstandingUrl } from "@global-wcag/shared";

function groupByPage(issues: ScanIssue[], fallbackUrl: string): Map<string, ScanIssue[]> {
  const m = new Map<string, ScanIssue[]>();
  for (const issue of issues) {
    const key = issue.pageUrl?.trim() || fallbackUrl;
    if (!m.has(key)) m.set(key, []);
    m.get(key)!.push(issue);
  }
  return new Map([...m.entries()].sort((a, b) => a[0].localeCompare(b[0])));
}

function impactClass(impact: string): string {
  if (impact === "critical") return "impact-badge impact-badge--critical";
  if (impact === "serious") return "impact-badge impact-badge--serious";
  if (impact === "moderate") return "impact-badge impact-badge--moderate";
  return "impact-badge impact-badge--minor";
}

function IssueCard({ issue }: { issue: ScanIssue }) {
  const [open, setOpen] = useState(false);
  const rule = getRuleById(issue.wcagCriterion);
  return (
    <article className="issue-card">
      <button type="button" className="issue-card__toggle" onClick={() => setOpen(!open)}>
        <span className={impactClass(issue.impact)}>{issue.impact}</span>
        <strong>
          {issue.wcagCriterion}
          {rule ? ` — ${rule.name}` : ""}
        </strong>
        <span className="muted-sm" style={{ margin: 0 }}>
          ({issue.status})
        </span>
        <span className="issue-chev">{open ? "▼" : "▶"}</span>
      </button>
      {open && (
        <div className="issue-card__body">
          {rule ? (
            <div className="issue-card__wcag">
              <p className="issue-card__wcag-meta">
                <span className="issue-principle">{rule.principle}</span>
                <span aria-hidden="true"> · </span>
                <span>{rule.guideline}</span>
                {rule.level !== "removed" ? (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>Level {rule.level}</span>
                  </>
                ) : null}
                <span aria-hidden="true"> · </span>
                <span>Risk: {rule.riskLevel}</span>
              </p>
              <p className="issue-card__wcag-summary">
                <strong>Success criterion (informative summary):</strong> {rule.officialSummary}
              </p>
              <p className="issue-card__wcag-links">
                <a href={wcagUnderstandingUrl(rule.name)} target="_blank" rel="noreferrer">
                  Understanding {issue.wcagCriterion}
                </a>
                <span aria-hidden="true"> · </span>
                <a
                  href="https://www.w3.org/WAI/WCAG22/quickref/?versions=2.2"
                  target="_blank"
                  rel="noreferrer"
                >
                  How to Meet WCAG 2.2 (Quick Reference)
                </a>
              </p>
              <details className="issue-card__details">
                <summary>UX / outcomes focus (review prompts)</summary>
                <ul className="issue-ux-list">
                  {rule.uxEvaluationFocus.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </details>
              <details className="issue-card__details">
                <summary>Required evidence for governance</summary>
                <ul className="issue-ux-list">
                  {rule.requiredEvidence.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </details>
            </div>
          ) : null}
          {issue.viewport && (
            <p>
              <strong>Viewport:</strong> {issue.viewport}
            </p>
          )}
          {issue.selector && (
            <p>
              <strong>Selector:</strong> <code style={{ wordBreak: "break-all" }}>{issue.selector}</code>
            </p>
          )}
          {issue.elementHtmlSnippet && (
            <details style={{ marginBottom: 8 }}>
              <summary>HTML snippet</summary>
              <pre className="snippet-pre">{issue.elementHtmlSnippet}</pre>
            </details>
          )}
          <p>
            <strong>What’s wrong</strong>
          </p>
          <p style={{ opacity: 0.92 }}>{issue.actualBehavior}</p>
          <p>
            <strong>Expected</strong>
          </p>
          <p style={{ opacity: 0.92 }}>{issue.expectedBehavior}</p>
          <p>
            <strong>How to fix</strong>
          </p>
          <p style={{ opacity: 0.92 }}>{issue.recommendedFix}</p>
          {rule?.suggestedFixes?.length ? (
            <p style={{ opacity: 0.85 }}>
              <strong>Registry hints:</strong> {rule.suggestedFixes.join(" · ")}
            </p>
          ) : null}
          <p>
            <strong>Reproduction</strong>
          </p>
          <ol style={{ margin: "4px 0 0", paddingLeft: 20 }}>
            {issue.reproductionSteps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
          <p className="issue-meta">
            Source: {issue.source}
            {issue.axeRuleId ? ` · axe: ${issue.axeRuleId}` : ""}
            {issue.customRuleId ? ` · rule: ${issue.customRuleId}` : ""}
            {issue.humanReviewRequired ? " · human review recommended" : ""}
          </p>
          {issue.screenshotBase64 && (
            <p>
              <img
                src={`data:image/jpeg;base64,${issue.screenshotBase64}`}
                alt=""
                className="evidence-img"
              />
            </p>
          )}
        </div>
      )}
    </article>
  );
}

export function ScanReportView({ report }: { report: ScanReport }) {
  const byPage = useMemo(() => groupByPage(report.issues, report.targetUrl), [report]);
  const [openPages, setOpenPages] = useState<Set<string>>(() => new Set([...byPage.keys()]));

  const toggle = (url: string) => {
    setOpenPages((prev) => {
      const next = new Set(prev);
      if (next.has(url)) next.delete(url);
      else next.add(url);
      return next;
    });
  };

  return (
    <div>
      <h3 style={{ marginTop: 0 }}>Findings by page</h3>
      <p className="report-lead">
        {report.issues.length} row(s) across {byPage.size} URL(s). Expand each finding for WCAG 2.2 context (principle,
        informal summary, WAI links), UX-focused review prompts, governance evidence expectations, then remediation detail.{" "}
        <Link to="/manual-aa">Manual AA testing guide</Link> maps every A/AA criterion to automation posture and human
        verification.
      </p>
      {report.contrastFalsePositivesSuppressed ? (
        <p className="callout report-meta">
          {report.contrastFalsePositivesSuppressed} automated contrast flag(s) from axe were omitted from this list
          because an in-page re-check at the painted pixels met WCAG AA (typical false positives on Elementor sticky
          headers and layered backgrounds).
        </p>
      ) : null}
      {report.crawlSummary ? (
        <p className="report-meta">
          Site crawl: {report.crawlSummary.pagesScanned} page(s) scanned ·{" "}
          {report.crawlSummary.urlsQueuedForAudit ?? report.crawlSummary.sitemapUrlsFound} queued after sampling ·
          sitemap {report.crawlSummary.sitemapUrlsFound} URL(s) post-filter · seed {report.crawlSummary.seedUrl}
          {report.crawlSummary.followInPageLinks ? " · links followed" : ""}
        </p>
      ) : null}
      {[...byPage.entries()].map(([pageUrl, list]) => {
        const open = openPages.has(pageUrl);
        return (
          <section key={pageUrl} className="page-section">
            <button type="button" className="page-section-toggle" onClick={() => toggle(pageUrl)}>
              <h4 className="page-section-title">
                <span className="chev">{open ? "▼" : "▶"}</span>
                <span className="page-url">{pageUrl}</span>
                <span className="page-count">({list.length})</span>
              </h4>
            </button>
            {open && list.map((issue) => <IssueCard key={issue.id} issue={issue} />)}
          </section>
        );
      })}
    </div>
  );
}
