import { FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import {
  OPPORTUNITY_STATUS_LABELS,
  type OpportunityStatus,
  type SalesScanBrief,
  type ServiceRecommendation,
} from "@global-wcag/shared";
import { useAuth } from "../context/AuthContext.js";
import { apiGet, apiSend } from "../lib/api.js";
import { requestOpportunityRescan, waitJobWithLogs } from "../lib/sales-rescan.js";
import { ScanActivityLog, type LogEntry } from "../components/ScanActivityLog.js";
import { SalesRidgeArt } from "../components/sales/SalesRidgeArt.js";
import { SalesScanResults } from "../components/sales/SalesScanResults.js";
import { ScanLensField } from "../components/sales/ScanLensField.js";
import {
  ScanTheaterModal,
  type ScanTheaterStatus,
} from "../components/sales/ScanTheaterModal.js";
import { SalesResultsModal } from "../components/sales/SalesResultsModal.js";
import { useScanStatus } from "../context/ScanStatusContext.js";
import { BRAND, ORG } from "../brand.js";
import { motionEnabled } from "../motion/theme.js";
import { PageShell } from "../components/PageShell.js";
import { EmptyState } from "../components/EmptyState.js";
import { ErrorAlert } from "../components/ErrorAlert.js";
import { LoadingBlock } from "../components/LoadingBlock.js";
import { TableWrap } from "../components/TableWrap.js";
import { Button, Checkbox, PageTabs } from "../components/ui/index.js";

interface OpportunityRow {
  id: string;
  status: OpportunityStatus;
  scanJobId: string | null;
  notes?: string | null;
  pricingEstimateCents?: number | null;
  pricingNote?: string | null;
  recommendedServices?: unknown;
  prospect: { id: string; businessName: string; websiteUrl: string };
  scanJob?: {
    id: string;
    status: string;
    progressMessage?: string | null;
    report?: { score: number | null; issueCount: number; emailStatus: string | null } | null;
  } | null;
}

interface ScanResultSummary {
  jobId: string;
  opportunityId: string;
  businessName: string;
  websiteUrl: string;
  brief: SalesScanBrief;
  recommendations?: ServiceRecommendation[] | null;
}

export function SalesPortalPage() {
  const { user, can, loading } = useAuth();
  const rootRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLElement>(null);

  const [websiteUrl, setWebsiteUrl] = useState("");
  const [ack, setAck] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [result, setResult] = useState<ScanResultSummary | null>(null);
  const [opportunities, setOpportunities] = useState<OpportunityRow[]>([]);
  const [oppsLoading, setOppsLoading] = useState(false);
  const [portalTab, setPortalTab] = useState("scan");
  const [theaterOpen, setTheaterOpen] = useState(false);
  const [theaterStatus, setTheaterStatus] = useState<ScanTheaterStatus>("running");
  const [resultsModalOpen, setResultsModalOpen] = useState(false);
  const { setScanning, setPhase, phase: scanPhase, message: scanMessage } = useScanStatus();

  const canScan = can("scan:create") && can("sales:prospect");

  useEffect(() => {
    /* Keep Results tab current while the popup is open; don't yank away mid-scan. */
    if (result && !busy) setPortalTab("results");
  }, [result, busy]);

  useEffect(() => {
    /* Initial Scan stays on Scan tab; theater overlays without yanking the tab. */
    if (busy && !theaterOpen) setPortalTab("scan");
  }, [busy, theaterOpen]);

  async function loadOpportunities() {
    if (!can("sales:opportunity")) return;
    setOppsLoading(true);
    try {
      const data = await apiGet<{ opportunities: OpportunityRow[] }>("/api/v1/sales/opportunities");
      setOpportunities(data.opportunities);
    } finally {
      setOppsLoading(false);
    }
  }

  useEffect(() => {
    if (!loading && user && can("sales:opportunity")) {
      void loadOpportunities().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user?.id]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !motionEnabled()) return;
    const line = root.querySelector<SVGPathElement>(".sales-ridge__line");
    const ctx = gsap.context(() => {
      if (line) {
        gsap.fromTo(
          line,
          { strokeDashoffset: 100, strokeDasharray: "100 100", opacity: 0.35 },
          { strokeDashoffset: 0, opacity: 1, duration: 1.2, ease: "power2.out" }
        );
      }
      gsap.fromTo(
        root.querySelectorAll("[data-reveal]"),
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.5, stagger: 0.06, ease: "power2.out", clearProps: "all" }
      );
    }, root);
    return () => ctx.revert();
  }, [user?.id]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canScan) {
      setErr("Your account can view reports but cannot start scans.");
      return;
    }
    if (!ack) {
      setErr("Please confirm you have permission to scan this website.");
      return;
    }
    const url = websiteUrl.trim();
    if (!url) {
      setErr("Enter a website URL to scan.");
      return;
    }

    setBusy(true);
    setErr(null);
    setLogs([]);
    setResult(null);
    setResultsModalOpen(false);
    setTheaterStatus("running");
    setTheaterOpen(true);
    setScanning(true, { phase: "starting", message: url });

    try {
      const created = await apiSend<{
        jobId: string;
        opportunityId: string;
        prospectId: string;
        targetUrl: string;
      }>("POST", "/api/v1/sales/scans", {
        url,
        authorizedAcknowledgement: true,
      });

      setLogs([
        {
          kind: "line",
          text: `Scan started for ${created.targetUrl || url}`,
          at: new Date().toISOString(),
        },
      ]);

      await waitJobWithLogs(created.jobId, (phase, message) => {
        setPhase(phase, message);
        setLogs((p) => [
          ...p.slice(-400),
          { kind: "progress", payload: { phase, message, at: new Date().toISOString() } },
        ]);
      });

      await apiSend("POST", `/api/v1/sales/opportunities/${created.opportunityId}/sync-from-scan`, {});
      const reportPayload = await apiGet<{
        opportunityId: string;
        jobId: string | null;
        prospect: { businessName: string; websiteUrl: string };
        brief: SalesScanBrief;
        recommendedServices?: ServiceRecommendation[] | null;
      }>(`/api/v1/sales/opportunities/${created.opportunityId}/report`);

      setResult({
        jobId: created.jobId,
        opportunityId: created.opportunityId,
        businessName: reportPayload.prospect.businessName,
        websiteUrl: reportPayload.prospect.websiteUrl,
        brief: reportPayload.brief,
        recommendations: reportPayload.recommendedServices,
      });
      await loadOpportunities();
      setLogs((p) => [
        ...p,
        { kind: "line", text: "Scan complete — results ready.", at: new Date().toISOString() },
      ]);
      setTheaterStatus("complete");
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
      setTheaterStatus("error");
    } finally {
      setBusy(false);
      setScanning(false);
    }
  }

  function closeScanTheater() {
    setTheaterOpen(false);
  }

  function closeResultsModal() {
    setResultsModalOpen(false);
    setPortalTab("results");
    requestAnimationFrame(() => {
      resultRef.current?.focus({ preventScroll: true });
    });
  }

  /** Theater complete → close theater and pop results modal (primary path). */
  function openResultsFromTheater() {
    setTheaterOpen(false);
    setPortalTab("results");
    setResultsModalOpen(true);
  }

  function reopenResultsModal() {
    if (!result) return;
    setResultsModalOpen(true);
  }

  async function onRescan() {
    if (!result || busy) return;
    setBusy(true);
    setErr(null);
    setResultsModalOpen(false);
    setTheaterStatus("running");
    setTheaterOpen(true);
    setLogs([
      {
        kind: "line",
        text: `Rescan started for ${result.websiteUrl} — prior jobs kept in history.`,
        at: new Date().toISOString(),
      },
    ]);
    setScanning(true, { phase: "starting", message: result.websiteUrl });
    try {
      const created = await requestOpportunityRescan(result.opportunityId);
      setLogs((p) => [
        ...p,
        {
          kind: "line",
          text: `Queued job ${created.jobId}${created.previousJobId ? ` (previous ${created.previousJobId})` : ""}`,
          at: new Date().toISOString(),
        },
      ]);
      await waitJobWithLogs(created.jobId, (phase, message) => {
        setPhase(phase, message);
        setLogs((p) => [
          ...p.slice(-400),
          { kind: "progress", payload: { phase, message, at: new Date().toISOString() } },
        ]);
      });
      await apiSend("POST", `/api/v1/sales/opportunities/${created.opportunityId}/sync-from-scan`, {});
      const reportPayload = await apiGet<{
        opportunityId: string;
        jobId: string | null;
        prospect: { businessName: string; websiteUrl: string };
        brief: SalesScanBrief;
        recommendedServices?: ServiceRecommendation[] | null;
      }>(`/api/v1/sales/opportunities/${created.opportunityId}/report`);
      setResult({
        jobId: created.jobId,
        opportunityId: created.opportunityId,
        businessName: reportPayload.prospect.businessName,
        websiteUrl: reportPayload.prospect.websiteUrl,
        brief: reportPayload.brief,
        recommendations: reportPayload.recommendedServices,
      });
      await loadOpportunities();
      setLogs((p) => [
        ...p,
        { kind: "line", text: "Rescan complete — fresh evidence ready.", at: new Date().toISOString() },
      ]);
      setTheaterStatus("complete");
    } catch (ex) {
      const msg = ex instanceof Error ? ex.message : String(ex);
      setErr(msg);
      setTheaterStatus("error");
    } finally {
      setBusy(false);
      setScanning(false);
    }
  }

  if (loading) {
    return (
      <PageShell background="silk" title="Scan a website" description="Checking your session…">
        <LoadingBlock label="Loading…" rows={3} />
      </PageShell>
    );
  }

  if (!user) {
    return (
      <PageShell
        background="silk"
        title="Scan a website"
        description="Sign in to check a prospect site and get a clear brief."
        actions={
          <Link className="ui-btn ui-btn--primary" to="/login">
            Sign in
          </Link>
        }
      >
        <EmptyState
          title="Sign in required"
          description="Your sales scans and history appear here after you sign in."
          action={
            <Link className="ui-btn ui-btn--primary" to="/login">
              Sign in
            </Link>
          }
        />
      </PageShell>
    );
  }

  if (!can("sales:prospect") && !can("sales:opportunity")) {
    return (
      <PageShell background="silk" title="Sales portal">
        <ErrorAlert title="Not authorized">Your role ({user.role}) cannot access the sales portal.</ErrorAlert>
      </PageShell>
    );
  }

  return (
    <PageShell background={busy || theaterOpen || resultsModalOpen ? "light-rays" : "silk"} hideHeader>
    <div ref={rootRef} className="sales-experience">
      <ScanTheaterModal
        open={theaterOpen}
        status={theaterStatus}
        websiteUrl={result?.websiteUrl || websiteUrl.trim() || null}
        businessName={result?.businessName}
        phase={scanPhase}
        message={scanMessage}
        logs={logs}
        error={theaterStatus === "error" ? err : null}
        onClose={closeScanTheater}
        onViewResults={openResultsFromTheater}
      />
      {result ? (
        <SalesResultsModal
          open={resultsModalOpen}
          onClose={closeResultsModal}
          businessName={result.businessName}
          websiteUrl={result.websiteUrl}
        >
          <SalesScanResults
            businessName={result.businessName}
            websiteUrl={result.websiteUrl}
            jobId={result.jobId}
            opportunityId={result.opportunityId}
            brief={result.brief}
            recommendations={result.recommendations}
            onRescan={canScan ? () => void onRescan() : undefined}
            rescanBusy={busy}
          />
          <p className="muted-sm" style={{ marginTop: "0.75rem" }}>
            Reports are also emailed to {user.email}.
          </p>
        </SalesResultsModal>
      ) : null}
      <header className="sales-hero" data-reveal>
        <div className="sales-hero__copy">
          <div className="sales-hero__brand">
            <img
              className="sales-hero__wordmark"
              src={ORG.logos.wordmarkWhite}
              alt={ORG.name}
              width={220}
              height={64}
              decoding="async"
            />
            <p className="sales-hero__product-line">
              <span className="sales-hero__product">{BRAND.short}</span>
              <span className="sales-hero__org-sub">{ORG.short} Media</span>
            </p>
          </div>
          <h1 className="sales-hero__title">Scan a website</h1>
          <p className="sales-hero__lede">
            Paste a prospect URL. We check how easy the site is to use, then open a clear brief with
            problems, proof, and reports for <strong>{user.email}</strong>.
          </p>
        </div>
        <ol className="sales-steps" aria-label="How to run a scan">
          <li>
            <span className="sales-steps__n" aria-hidden>
              1
            </span>
            Paste the website address
          </li>
          <li>
            <span className="sales-steps__n" aria-hidden>
              2
            </span>
            Confirm you may scan it
          </li>
          <li>
            <span className="sales-steps__n" aria-hidden>
              3
            </span>
            Press Scan
          </li>
        </ol>
        {/* Decorative ridge sits below copy — never under readable steps */}
        <div className="sales-hero__atmosphere" aria-hidden>
          <SalesRidgeArt />
        </div>
      </header>

      <PageTabs
        aria-label="Sales portal sections"
        value={portalTab}
        onValueChange={setPortalTab}
        tabs={[
          {
            id: "scan",
            label: "Scan",
            panel: (
              <>
                {canScan ? (
                  <form className="sales-scan" onSubmit={onSubmit} aria-labelledby="sales-scan-heading" noValidate>
                    <h2 id="sales-scan-heading" className="visually-hidden">
                      Scan a website
                    </h2>
                    <div data-reveal>
                      <p className="sales-step-label">
                        <span className="sales-steps__n" aria-hidden>
                          1
                        </span>
                        Website address
                      </p>
                      <ScanLensField
                        value={websiteUrl}
                        onChange={setWebsiteUrl}
                        busy={busy}
                        disabled={busy}
                      />
                    </div>
                    <div data-reveal>
                      <p className="sales-step-label">
                        <span className="sales-steps__n" aria-hidden>
                          2
                        </span>
                        Permission
                      </p>
                      <Checkbox
                        checked={ack}
                        onChange={(e) => setAck(e.target.checked)}
                        required
                        disabled={busy}
                        label={
                          <>
                            I have permission to scan this website. Results help plan fixes — they are{" "}
                            <strong>not</strong> a legal certificate.
                          </>
                        }
                      />
                    </div>
                    {err ? (
                      <ErrorAlert
                        title="Scan could not finish"
                        hint="Your URL and acknowledgement are still here — fix the issue and press Scan again."
                      >
                        {err}
                      </ErrorAlert>
                    ) : null}
                    <div className="sales-scan__actions" data-reveal>
                      <p className="sales-step-label">
                        <span className="sales-steps__n" aria-hidden>
                          3
                        </span>
                        Run the check
                      </p>
                      <Button
                        type="submit"
                        variant="primary"
                        className="sales-scan__cta"
                        disabled={busy || !ack || !websiteUrl.trim()}
                      >
                        {busy ? "Scanning…" : "Scan"}
                      </Button>
                      <p className="sales-scan__meta muted-sm">
                        Fast sample of up to 5 pages (home + high-value). Standards are chosen automatically.
                      </p>
                    </div>
                  </form>
                ) : (
                  <div className="sales-panel" data-reveal>
                    <p className="muted" style={{ margin: 0 }}>
                      Your account can view reports but cannot start new scans. Ask a sales rep or manager for help.
                    </p>
                  </div>
                )}
                {busy && !theaterOpen ? (
                  <section className="sales-progress" aria-live="polite" aria-busy="true" data-reveal>
                    <h2 className="sales-section-title">Working on it</h2>
                    <p className="muted">
                      Stay on this page. Results open automatically when the check finishes.
                    </p>
                    <div className="activity-log-wrap">
                      <ScanActivityLog entries={logs} />
                    </div>
                    <div className="sales-scan__actions" style={{ marginTop: "0.75rem" }}>
                      <Button type="button" variant="secondary" onClick={() => setTheaterOpen(true)}>
                        Show scan theater
                      </Button>
                    </div>
                  </section>
                ) : null}
                {!busy && logs.length > 0 && !result ? (
                  <div className="activity-log-wrap" data-reveal>
                    <ScanActivityLog entries={logs} />
                  </div>
                ) : null}
              </>
            ),
          },
          {
            id: "results",
            label: "Results",
            badge: result ? "Ready" : undefined,
            panel: result ? (
              <section ref={resultRef} className="sales-result" aria-live="polite" tabIndex={-1}>
                <div className="sales-result__actions">
                  <Button type="button" variant="secondary" onClick={reopenResultsModal}>
                    Open results popup
                  </Button>
                </div>
                <SalesScanResults
                  businessName={result.businessName}
                  websiteUrl={result.websiteUrl}
                  jobId={result.jobId}
                  opportunityId={result.opportunityId}
                  brief={result.brief}
                  recommendations={result.recommendations}
                  onRescan={canScan ? () => void onRescan() : undefined}
                  rescanBusy={busy}
                />
                <p className="muted-sm" style={{ marginTop: "0.75rem" }}>
                  Reports are also emailed to {user.email}.
                </p>
              </section>
            ) : (
              <EmptyState
                title="No results yet"
                description="Run a scan from the Scan tab. When it finishes, results pop up automatically."
              />
            ),
          },
          {
            id: "history",
            label: "History",
            badge: opportunities.length || undefined,
            panel: (
              <section className="sales-opps" aria-labelledby="sales-opps-heading" data-reveal>
                <div className="sales-opps__head">
                  <h2 id="sales-opps-heading" className="sales-section-title">
                    Recent prospects
                  </h2>
                  <p className="muted-sm" style={{ margin: 0 }}>
                    Open any row for the full pitch-ready summary, proof, and PDFs.
                  </p>
                </div>
                {oppsLoading && opportunities.length === 0 ? (
                  <p className="muted">Loading opportunities…</p>
                ) : opportunities.length === 0 ? (
                  <EmptyState
                    title="No scans yet"
                    description="Paste a prospect website on the Scan tab and press Scan to create the first opportunity."
                  />
                ) : (
                  <TableWrap className="sales-opps__table-wrap">
                    <table className="sales-opps__table">
                      <thead>
                        <tr>
                          <th scope="col">Business</th>
                          <th scope="col">Status</th>
                          <th scope="col">Scan</th>
                          <th scope="col">Score</th>
                          <th scope="col">
                            <span className="visually-hidden">Actions</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {opportunities.map((o) => (
                          <tr key={o.id}>
                            <td>
                              <div className="sales-opps__name">{o.prospect.businessName}</div>
                              <div className="muted-sm">{o.prospect.websiteUrl}</div>
                            </td>
                            <td>{OPPORTUNITY_STATUS_LABELS[o.status]}</td>
                            <td>{o.scanJob?.status ?? "—"}</td>
                            <td>{o.scanJob?.report?.score ?? "—"}</td>
                            <td>
                              <Link to={`/sales/opportunities/${o.id}`}>View</Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableWrap>
                )}
              </section>
            ),
          },
        ]}
      />
    </div>
    </PageShell>
  );
}
