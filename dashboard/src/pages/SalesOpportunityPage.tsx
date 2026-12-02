import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  OPPORTUNITY_STATUSES,
  OPPORTUNITY_STATUS_LABELS,
  type OpportunityStatus,
  type SalesScanBrief,
  type ServiceRecommendation,
} from "@global-wcag/shared";
import { useAuth } from "../context/AuthContext.js";
import { apiGet, apiSend } from "../lib/api.js";
import { requestOpportunityRescan, waitJobWithLogs } from "../lib/sales-rescan.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";
import { useScanStatus } from "../context/ScanStatusContext.js";
import { PageShell } from "../components/PageShell.js";
import { ErrorAlert } from "../components/ErrorAlert.js";
import { EmptyState } from "../components/EmptyState.js";
import { LoadingBlock } from "../components/LoadingBlock.js";
import { SalesScanResults } from "../components/sales/SalesScanResults.js";
import {
  ScanTheaterModal,
  type ScanTheaterStatus,
} from "../components/sales/ScanTheaterModal.js";
import { SalesResultsModal } from "../components/sales/SalesResultsModal.js";
import { type LogEntry } from "../components/ScanActivityLog.js";
import { Button, Field, PageTabs, Select, Textarea } from "../components/ui/index.js";

interface OpportunityDetail {
  id: string;
  status: OpportunityStatus;
  notes: string | null;
  pricingEstimateCents: number | null;
  pricingNote: string | null;
  recommendedServices: ServiceRecommendation[] | null;
  scanJobId: string | null;
  prospect: {
    id: string;
    businessName: string;
    websiteUrl: string;
    contactName: string | null;
    contactEmail: string | null;
  };
  scanJob?: {
    id: string;
    status: string;
    report?: {
      score: number | null;
      issueCount: number;
      emailStatus: string | null;
      executivePdfKey: string | null;
      technicalPdfKey: string | null;
    } | null;
  } | null;
}

export function SalesOpportunityPage() {
  const { opportunityId } = useParams();
  const { can } = useAuth();
  const canRescan = can("scan:create") && can("sales:prospect");
  const [opp, setOpp] = useState<OpportunityDetail | null>(null);
  const [brief, setBrief] = useState<SalesScanBrief | null>(null);
  const [briefErr, setBriefErr] = useState<string | null>(null);
  const [status, setStatus] = useState<OpportunityStatus>("NEW_PROSPECT");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [rescanBusy, setRescanBusy] = useState(false);
  const [oppTab, setOppTab] = useState("brief");
  const [theaterOpen, setTheaterOpen] = useState(false);
  const [theaterStatus, setTheaterStatus] = useState<ScanTheaterStatus>("running");
  const [theaterLogs, setTheaterLogs] = useState<LogEntry[]>([]);
  const [resultsModalOpen, setResultsModalOpen] = useState(false);
  const [scanHistory, setScanHistory] = useState<
    Array<{
      id: string;
      status: string;
      createdAt: string;
      completedAt: string | null;
      report?: { score: number | null; issueCount: number } | null;
    }>
  >([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const briefRevealRef = useRef<HTMLDivElement>(null);
  const { setScanning, setPhase, phase: scanPhase, message: scanMessage } = useScanStatus();
  useGsapReveal(rootRef, [opp?.id, brief?.uniqueFindingCount, oppTab]);

  async function loadBrief(id: string) {
    setBriefErr(null);
    try {
      const data = await apiGet<{
        brief: SalesScanBrief;
        recommendedServices?: ServiceRecommendation[] | null;
      }>(`/api/v1/sales/opportunities/${id}/report`);
      setBrief(data.brief);
      if (data.recommendedServices?.length) {
        setOpp((prev) =>
          prev
            ? {
                ...prev,
                recommendedServices: data.recommendedServices as ServiceRecommendation[],
              }
            : prev
        );
      }
    } catch (e) {
      setBrief(null);
      setBriefErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function load() {
    if (!opportunityId) return;
    const data = await apiGet<{
      opportunity: OpportunityDetail;
      scanHistory?: typeof scanHistory;
    }>(`/api/v1/sales/opportunities/${opportunityId}`);
    setOpp(data.opportunity);
    setStatus(data.opportunity.status);
    setNotes(data.opportunity.notes ?? "");
    setScanHistory(data.scanHistory ?? []);
    if (data.opportunity.scanJob?.report) {
      await loadBrief(opportunityId);
    } else {
      setBrief(null);
    }
  }

  function closeScanTheater() {
    setTheaterOpen(false);
  }

  function closeResultsModal() {
    setResultsModalOpen(false);
    setOppTab("brief");
    requestAnimationFrame(() => {
      briefRevealRef.current?.focus({ preventScroll: true });
    });
  }

  /** Theater complete → pop results modal (primary path; no View results click). */
  function openResultsFromTheater() {
    setTheaterOpen(false);
    setOppTab("brief");
    setResultsModalOpen(true);
  }

  async function onRescan() {
    if (!opportunityId || rescanBusy) return;
    setRescanBusy(true);
    setErr(null);
    setMsg(null);
    setResultsModalOpen(false);
    setTheaterStatus("running");
    setTheaterOpen(true);
    setTheaterLogs([
      {
        kind: "line",
        text: `Rescan started for ${opp?.prospect.websiteUrl ?? "site"} — prior jobs kept in history.`,
        at: new Date().toISOString(),
      },
    ]);
    setScanning(true, { phase: "starting", message: opp?.prospect.websiteUrl });
    try {
      const created = await requestOpportunityRescan(opportunityId);
      setMsg(`Rescan queued (${created.jobId}). Prior jobs kept.`);
      setTheaterLogs((p) => [
        ...p,
        {
          kind: "line",
          text: `Queued job ${created.jobId}${created.previousJobId ? ` (previous ${created.previousJobId})` : ""}`,
          at: new Date().toISOString(),
        },
      ]);
      await waitJobWithLogs(created.jobId, (phase, message) => {
        setPhase(phase, message);
        setTheaterLogs((p) => [
          ...p.slice(-400),
          { kind: "progress", payload: { phase, message, at: new Date().toISOString() } },
        ]);
      });
      await apiSend("POST", `/api/v1/sales/opportunities/${opportunityId}/sync-from-scan`, {});
      await load();
      setMsg("Rescan complete — showing latest results. Older scans remain in history.");
      setTheaterLogs((p) => [
        ...p,
        { kind: "line", text: "Rescan complete — fresh evidence ready.", at: new Date().toISOString() },
      ]);
      setTheaterStatus("complete");
    } catch (ex) {
      const message = ex instanceof Error ? ex.message : String(ex);
      setErr(message);
      setTheaterStatus("error");
    } finally {
      setRescanBusy(false);
      setScanning(false);
    }
  }

  useEffect(() => {
    if (!opportunityId) return;
    void load().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [opportunityId]);

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!opportunityId) return;
    setErr(null);
    setMsg(null);
    try {
      const data = await apiSend<{ opportunity: OpportunityDetail }>(
        "PATCH",
        `/api/v1/sales/opportunities/${opportunityId}`,
        { status, notes }
      );
      setOpp(data.opportunity);
      setMsg("Saved");
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    }
  }

  async function refreshRecs() {
    if (!opportunityId) return;
    setErr(null);
    try {
      const data = await apiSend<{
        opportunity: OpportunityDetail;
        recommendations: ServiceRecommendation[];
      }>("POST", `/api/v1/sales/opportunities/${opportunityId}/sync-from-scan`, {});
      setOpp(data.opportunity);
      setMsg("Recommendations refreshed from scan evidence");
      await loadBrief(opportunityId);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    }
  }

  if (!can("sales:opportunity")) {
    return (
      <PageShell background="silk" title="Opportunity">
        <p className="err-text">Not authorized</p>
      </PageShell>
    );
  }

  if (!opp) {
    return (
      <PageShell background="silk" title="Prospect">
        {err ? <ErrorAlert>{err}</ErrorAlert> : <LoadingBlock label="Loading prospect…" rows={4} />}
      </PageShell>
    );
  }

  const recs = (opp.recommendedServices ?? []) as ServiceRecommendation[];

  return (
    <PageShell
      background={rescanBusy || theaterOpen || resultsModalOpen ? "light-rays" : "silk"}
      title={opp.prospect.businessName}
      description={opp.prospect.websiteUrl}
      eyebrow={<Link to="/sales">← Back to scan a website</Link>}
    >
      <ScanTheaterModal
        open={theaterOpen}
        status={theaterStatus}
        websiteUrl={opp.prospect.websiteUrl}
        businessName={opp.prospect.businessName}
        phase={scanPhase}
        message={scanMessage}
        logs={theaterLogs}
        error={theaterStatus === "error" ? err : null}
        onClose={closeScanTheater}
        onViewResults={openResultsFromTheater}
      />
      {opp.scanJobId && brief ? (
        <SalesResultsModal
          open={resultsModalOpen}
          onClose={closeResultsModal}
          businessName={opp.prospect.businessName}
          websiteUrl={opp.prospect.websiteUrl}
        >
          <SalesScanResults
            businessName={opp.prospect.businessName}
            websiteUrl={opp.prospect.websiteUrl}
            jobId={opp.scanJobId}
            opportunityId={opp.id}
            brief={brief}
            recommendations={recs}
            hideOpportunityLink
            onRescan={canRescan ? () => void onRescan() : undefined}
            rescanBusy={rescanBusy}
          />
        </SalesResultsModal>
      ) : null}
      <div ref={rootRef} className="sales-opp-detail">
        <div className="callout section-panel" style={{ marginBottom: "1rem" }}>
          Same scan data as the technical scanner — organized for the sales conversation. Use it to pitch fixes and
          monitoring, not legal risk.
        </div>
        {err && <ErrorAlert>{err}</ErrorAlert>}
        {msg && <p className="muted">{msg}</p>}

        <PageTabs
          aria-label="Opportunity sections"
          value={oppTab}
          onValueChange={setOppTab}
          tabs={[
            {
              id: "brief",
              label: "Brief",
              panel:
                opp.scanJobId && brief ? (
                  <div
                    ref={briefRevealRef}
                    className="sales-result sales-result--embedded"
                    data-reveal
                    tabIndex={-1}
                  >
                    <div className="sales-result__actions">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setResultsModalOpen(true)}
                      >
                        Open results popup
                      </Button>
                    </div>
                    <SalesScanResults
                      businessName={opp.prospect.businessName}
                      websiteUrl={opp.prospect.websiteUrl}
                      jobId={opp.scanJobId}
                      opportunityId={opp.id}
                      brief={brief}
                      recommendations={recs}
                      hideOpportunityLink
                      onRescan={canRescan ? () => void onRescan() : undefined}
                      rescanBusy={rescanBusy}
                    />
                    <div className="row" style={{ marginTop: "0.75rem" }}>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => void refreshRecs()}
                        disabled={rescanBusy}
                      >
                        Refresh “How we can help” from scan
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div data-reveal>
                    <h3 className="section-panel__title">Scan evidence</h3>
                    <p className="muted-sm">
                      Job {opp.scanJobId ?? "—"} · {opp.scanJob?.status ?? "n/a"} · score{" "}
                      {opp.scanJob?.report?.score ?? "—"}
                    </p>
                    {briefErr ? (
                      <p className="muted-sm">{briefErr}</p>
                    ) : (
                      <EmptyState
                        title="Report not ready"
                        description="Complete a sales scan to load severity, barriers, screenshots, and PDFs here."
                      />
                    )}
                    {opp.scanJobId ? (
                      <div className="row">
                        <Button type="button" variant="ghost" onClick={() => void refreshRecs()}>
                          Refresh “How we can help” from scan
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ),
            },
            {
              id: "pipeline",
              label: "Pipeline",
              panel: (
                <form className="stack" onSubmit={onSave} data-reveal>
                  <Field label="Status" htmlFor="opp-status">
                    <Select
                      id="opp-status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as OpportunityStatus)}
                    >
                      {OPPORTUNITY_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {OPPORTUNITY_STATUS_LABELS[s]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Notes" htmlFor="opp-notes">
                    <Textarea
                      id="opp-notes"
                      rows={4}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </Field>
                  {opp.pricingEstimateCents != null ? (
                    <p className="muted-sm">
                      Pricing estimate: ${(opp.pricingEstimateCents / 100).toFixed(2)} —{" "}
                      {opp.pricingNote || "Estimate only — not a quote or contract."}
                    </p>
                  ) : (
                    <p className="muted-sm">No pricing estimate set (requires sales:pricing_config).</p>
                  )}
                  <Button type="submit" variant="primary">
                    Update opportunity
                  </Button>
                  <p className="muted-sm">
                    Prospect contact {opp.prospect.contactEmail || "(none)"} is never used for automatic report
                    delivery.
                  </p>
                </form>
              ),
            },
            {
              id: "history",
              label: "History",
              badge: scanHistory.length || undefined,
              panel: (
                <div data-reveal>
                  <h3 className="section-panel__title">Scan history</h3>
                  <p className="muted-sm">
                    Rescans keep every prior job. Latest results drive the Brief tab; older PDFs stay downloadable by
                    job id.
                  </p>
                  {scanHistory.length === 0 ? (
                    <EmptyState
                      title="No scan jobs yet"
                      description="Run a scan or rescan to populate history."
                    />
                  ) : (
                    <ul className="muted-sm" style={{ margin: "0.5rem 0 0", paddingLeft: "1.1rem" }}>
                      {scanHistory.map((j) => (
                        <li key={j.id}>
                          {j.id === opp.scanJobId ? <strong>Latest · </strong> : null}
                          {j.status}
                          {j.report?.score != null ? ` · score ${j.report.score}` : ""} · {j.id}
                          {j.report ? (
                            <>
                              {" "}
                              · <a href={`/api/v1/scans/${j.id}/reports/executive.pdf`}>Executive PDF</a>
                              {" · "}
                              <a href={`/api/v1/scans/${j.id}/reports/technical.pdf`}>Technical PDF</a>
                            </>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>
    </PageShell>
  );
}
