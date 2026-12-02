import { Link } from "react-router-dom";
import type { SalesScanBrief, ServiceRecommendation } from "@global-wcag/shared";
import { downloadJobPdf } from "../../lib/scanner.js";
import { impactBadgeClass, severityPlain, type SeverityKey } from "../../lib/severity-copy.js";
import { ErrorAlert } from "../ErrorAlert.js";
import { Button } from "../ui/index.js";
import { useState } from "react";

export interface SalesScanResultsProps {
  businessName: string;
  websiteUrl: string;
  jobId: string;
  opportunityId: string;
  brief: SalesScanBrief;
  /** Prefer opportunity-stored recs when present; fall back to brief. */
  recommendations?: ServiceRecommendation[] | null;
  /** Hide “Open opportunity” when already on that page. */
  hideOpportunityLink?: boolean;
  className?: string;
  /** Queue a new scan for the same prospect without deleting history. */
  onRescan?: () => void;
  rescanBusy?: boolean;
}

const SEVERITY_ORDER: SeverityKey[] = ["critical", "serious", "moderate", "minor"];

export function SalesScanResults({
  businessName,
  websiteUrl,
  jobId,
  opportunityId,
  brief,
  recommendations,
  hideOpportunityLink,
  className,
  onRescan,
  rescanBusy,
}: SalesScanResultsProps) {
  const [pdfErr, setPdfErr] = useState<string | null>(null);
  const recs = (recommendations?.length ? recommendations : brief.recommendations) ?? [];
  const sev = brief.severity;
  const totalSev = sev.critical + sev.serious + sev.moderate + sev.minor;

  async function onDownload(kind: "executive" | "technical") {
    setPdfErr(null);
    try {
      await downloadJobPdf(jobId, kind);
    } catch (ex) {
      setPdfErr(ex instanceof Error ? ex.message : String(ex));
    }
  }

  return (
    <div className={`sales-brief${className ? ` ${className}` : ""}`}>
      <header className="sales-brief__header">
        <p className="sales-result__eyebrow">Ready for your conversation</p>
        <h2 className="sales-result__title">{businessName}</h2>
        <p className="sales-result__url muted-sm">{websiteUrl || brief.targetUrl}</p>
      </header>

      <section className="sales-brief__section" aria-labelledby="sales-brief-snapshot">
        <h3 id="sales-brief-snapshot" className="sales-brief__h">
          1. Snapshot
        </h3>
        <p className="muted-sm sales-brief__lede">
          A quick picture of how usable the site looks in this automated check — not a legal certificate.
        </p>
        <div className="sales-brief__snapshot">
          <div className="sales-brief__score">
            <span className="sales-brief__score-value">{brief.score != null ? brief.score : "—"}</span>
            <span className="sales-brief__score-label">Site health (auto)</span>
            <span className="muted-sm">out of 100</span>
          </div>
          <ul className="sales-brief__counts">
            <li>
              <strong>{brief.occurrenceCount}</strong>
              <span className="muted-sm">problems found</span>
            </li>
            <li>
              <strong>{brief.uniqueFindingCount}</strong>
              <span className="muted-sm">unique issues</span>
            </li>
            <li>
              <strong>{brief.uniqueRuleCount}</strong>
              <span className="muted-sm">issue types</span>
            </li>
            <li>
              <strong>{brief.pagesTouched}</strong>
              <span className="muted-sm">pages with issues</span>
            </li>
          </ul>
        </div>
        {totalSev > 0 ? (
          <div className="sales-brief__severity" role="group" aria-label="How serious the problems are">
            {SEVERITY_ORDER.map((key) => {
              const n = sev[key];
              const plain = severityPlain(key);
              return (
                <span key={key} className={`sales-brief__sev sales-brief__sev--${key}`}>
                  <span className={plain.badgeClass} title={plain.visitor}>
                    {plain.short}
                  </span>
                  <strong>{n}</strong>
                </span>
              );
            })}
          </div>
        ) : (
          <p className="muted-sm">This run did not flag automated fail/warning problems.</p>
        )}
        <details className="sales-brief__glossary">
          <summary>What these severity labels mean</summary>
          <ul>
            {SEVERITY_ORDER.map((key) => (
              <li key={key}>
                <span className={impactBadgeClass(key)}>{severityPlain(key).short}</span>
                <span className="muted-sm"> — {severityPlain(key).visitor}</span>
              </li>
            ))}
          </ul>
        </details>
        <p className="muted-sm sales-brief__coverage">{brief.coverageNote}</p>
        {brief.coverageMatrix ? (
          <div className="sales-brief__coverage-matrix muted-sm">
            <p style={{ margin: "0.5rem 0 0.25rem" }}>
              WCAG coverage ({brief.coverageMatrix.inScopeCriteria} success criteria in scope):{" "}
              <strong>{brief.coverageMatrix.buckets.confirmed_violation}</strong> confirmed ·{" "}
              <strong>{brief.coverageMatrix.buckets.potential_issue}</strong> potential ·{" "}
              <strong>{brief.coverageMatrix.buckets.automated_pass}</strong> automated pass ·{" "}
              <strong>
                {brief.coverageMatrix.buckets.manual_review_required +
                  brief.coverageMatrix.buckets.not_tested}
              </strong>{" "}
              still need human/AT evidence
            </p>
            <p style={{ margin: 0 }}>{brief.coverageMatrix.disclaimer}</p>
          </div>
        ) : null}
        <p className="sales-brief__disclaimer muted-sm">{brief.scoreDisclaimer}</p>
        {brief.scoreHonestyNote ? (
          <p className="sales-brief__disclaimer muted-sm">
            {brief.highSeverityDensity ? "High-severity density: " : ""}
            {brief.scoreHonestyNote}
          </p>
        ) : null}
      </section>

      <section className="sales-brief__section" aria-labelledby="sales-brief-barriers">
        <h3 id="sales-brief-barriers" className="sales-brief__h">
          2. What visitors struggle with
        </h3>
        <p className="muted-sm sales-brief__lede">
          Lead with these talking points. Pitch fixes, redesign, or ongoing monitoring — not lawsuit risk.
        </p>
        {brief.topBarriers.length === 0 ? (
          <p className="muted">No top barriers grouped from this scan.</p>
        ) : (
          <ol className="sales-brief__barriers">
            {brief.topBarriers.map((b) => {
              const plain = severityPlain(b.impact);
              return (
                <li key={b.key}>
                  <div className="sales-brief__barrier-top">
                    <span className={plain.badgeClass}>{plain.short}</span>
                    <strong>
                      {b.ruleName ?? `Guideline ${b.wcagCriterion}`}
                    </strong>
                    <span className="muted-sm">
                      Seen {b.occurrenceCount}× on {b.pageCount} page{b.pageCount === 1 ? "" : "s"}
                    </span>
                  </div>
                  <p className="sales-brief__barrier-impact">{b.visitorImpact}</p>
                  <p className="muted-sm sales-brief__barrier-ref">Reference: WCAG {b.wcagCriterion}</p>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section className="sales-brief__section" aria-labelledby="sales-brief-proof">
        <h3 id="sales-brief-proof" className="sales-brief__h">
          3. Proof
        </h3>
        {brief.screenshots.length > 0 ? (
          <>
            <p className="muted-sm sales-brief__lede">
              Real screenshots from the scan ({brief.screenshots.length} shown
              {brief.screenshots.length >= 24 ? ", capped for this view" : ""}). Use these as visual evidence in the
              pitch.
            </p>
            <ul className="sales-brief__shots">
              {brief.screenshots.map((shot) => {
                const plain = severityPlain(shot.impact);
                return (
                  <li key={shot.issueId} className="sales-brief__shot">
                    <img
                      src={`data:image/jpeg;base64,${shot.screenshotBase64}`}
                      alt=""
                      className="sales-brief__shot-img"
                    />
                    <div className="sales-brief__shot-meta">
                      <span className={plain.badgeClass}>{plain.short}</span>
                      <span className="muted-sm">WCAG {shot.wcagCriterion}</span>
                      <p className="sales-brief__shot-impact">{shot.visitorImpact}</p>
                      <p className="muted-sm sales-brief__shot-url">{shot.pageUrl}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="muted-sm">
            {brief.screenshotCaptureEnabled
              ? "Some findings had screenshot fields, but none met the filter for this view."
              : "No issue screenshots were stored for this job. Run a new sales scan to capture proof images automatically."}
          </p>
        )}
      </section>

      <section className="sales-brief__section" aria-labelledby="sales-brief-services">
        <h3 id="sales-brief-services" className="sales-brief__h">
          4. How we can help
        </h3>
        <p className="muted-sm sales-brief__lede">
          Suggested service areas based on the same findings — use as a scoping checklist for the next call.
        </p>
        {recs.length === 0 ? (
          <p className="muted">No service suggestions yet — sync after a completed scan.</p>
        ) : (
          <ul className="sales-brief__recs">
            {recs.map((r) => (
              <li key={r.category}>
                <strong>{r.label}</strong>
                <span className="muted-sm"> · {r.findingCount} related finding(s)</span>
                <p className="sales-brief__rec-rationale">{r.rationale}</p>
                {r.relatedCriteria.length ? (
                  <p className="muted-sm">Tied to: {r.relatedCriteria.join(", ")}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="sales-brief__section" aria-labelledby="sales-brief-reports">
        <h3 id="sales-brief-reports" className="sales-brief__h">
          5. Reports to share
        </h3>
        <p className="muted-sm sales-brief__lede">
          Download the short executive overview or the detailed technical PDF. You must own this prospect (or be on
          the market team) to download.
        </p>
        {pdfErr ? (
          <ErrorAlert title="Could not download PDF" hint="Try again, or confirm you can access this opportunity.">
            {pdfErr}
          </ErrorAlert>
        ) : null}
        <div className="sales-result__actions row">
          <Button type="button" variant="accent" onClick={() => void onDownload("executive")}>
            Download executive PDF
          </Button>
          <Button type="button" variant="secondary" onClick={() => void onDownload("technical")}>
            Download technical PDF
          </Button>
          {onRescan ? (
            <Button type="button" variant="primary" disabled={rescanBusy} onClick={onRescan}>
              {rescanBusy ? "Rescanning…" : "Rescan"}
            </Button>
          ) : null}
          {!hideOpportunityLink ? (
            <Link className="ui-btn ui-btn--ghost" to={`/sales/opportunities/${opportunityId}`}>
              Open opportunity
            </Link>
          ) : null}
          <Link
            className="ui-btn ui-btn--ghost"
            to={`/sr-preview?jobId=${encodeURIComponent(jobId)}&url=${encodeURIComponent(websiteUrl || brief.targetUrl || "")}`}
          >
            SR preview (a11y tree)
          </Link>
        </div>
        {onRescan ? (
          <p className="muted-sm" style={{ marginTop: "0.5rem" }}>
            Rescan queues a new job for the same site. Prior scans, scores, and PDFs stay available in history.
          </p>
        ) : null}
        <p className="sales-brief__disclaimer muted-sm">{brief.methodologyDisclaimer}</p>
      </section>
    </div>
  );
}
