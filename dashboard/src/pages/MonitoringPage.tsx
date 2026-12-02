import { FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  canCancelScanJob,
  inFlightScanLabel,
  isInFlightScanStatus,
  type InFlightScanStatus,
} from "@global-wcag/shared";
import { useAuth } from "../context/AuthContext.js";
import { apiGet, apiSend } from "../lib/api.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";
import { PageShell } from "../components/PageShell.js";
import { ErrorAlert } from "../components/ErrorAlert.js";
import { EmptyState } from "../components/EmptyState.js";
import { LoadingBlock } from "../components/LoadingBlock.js";
import { TableWrap } from "../components/TableWrap.js";
import { Button, Field, Input, PageTabs, Select } from "../components/ui/index.js";

interface PortfolioSummary {
  monitoredSites: number;
  dueSoon: number;
  needingAttention: number;
  openFindings: number;
  pendingVerification: number;
  recentRegressions: number;
  methodologyDriftComparisons30d: number;
}

interface InFlightScan {
  id: string;
  status: InFlightScanStatus | string;
}

interface AttentionSite {
  id: string;
  domainName: string | null;
  name: string | null;
  baseUrl: string;
  openFindingCount: number;
  lastRegressionCount: number;
  lastHealthScore: number | null;
  monitoringEnabled: boolean;
  nextScanAt: string | null;
  lastScanAt: string | null;
  inFlightScan?: InFlightScan | null;
}

interface ScanHistoryRow {
  id: string;
  status: string;
  targetUrl: string;
  createdAt: string;
  completedAt: string | null;
  progressMessage: string | null;
  report: { score: number | null; issueCount: number | null } | null;
}

export function MonitoringPage() {
  const { can, loading, providers } = useAuth();
  const rootRef = useRef<HTMLDivElement>(null);
  useGsapReveal(rootRef, []);

  const canRead = can("monitoring:read") || providers?.allowDevOpenAuth;
  const canManage = can("monitoring:manage") || providers?.allowDevOpenAuth;

  const [summary, setSummary] = useState<PortfolioSummary | null>(null);
  const [top, setTop] = useState<AttentionSite[]>([]);
  const [disclaimer, setDisclaimer] = useState("");
  const [websiteId, setWebsiteId] = useState("");
  const [frequency, setFrequency] = useState("WEEKLY");
  const [maxPages, setMaxPages] = useState(15);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [monTab, setMonTab] = useState("overview");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [scanHistory, setScanHistory] = useState<ScanHistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [runNowPending, setRunNowPending] = useState<Set<string>>(new Set());
  const [cancelPending, setCancelPending] = useState<Set<string>>(new Set());

  async function load() {
    const data = await apiGet<{
      summary: PortfolioSummary;
      topAttention: AttentionSite[];
      disclaimer: string;
    }>("/api/v1/monitoring/portfolio");
    setSummary(data.summary);
    setTop(data.topAttention);
    setDisclaimer(data.disclaimer);
  }

  /** Manage-only heal: POST (CSRF) — never via GET portfolio. */
  async function consolidateDomainsIfAllowed() {
    if (!canManage) return;
    try {
      const result = await apiSend<{ duplicatesMerged: number }>(
        "POST",
        "/api/v1/monitoring/consolidate-domains",
        {}
      );
      if (result.duplicatesMerged) {
        setMsg(
          `Merged ${result.duplicatesMerged} duplicate domain row(s) into canonical sites.`
        );
      }
    } catch {
      // Non-blocking: portfolio still loads if consolidate fails.
    }
  }

  useEffect(() => {
    if (!loading && canRead) {
      void (async () => {
        try {
          await consolidateDomainsIfAllowed();
          await load();
        } catch (e) {
          setErr(e instanceof Error ? e.message : String(e));
        }
      })();
    }
  }, [loading, canRead, canManage]);

  async function openDomain(id: string) {
    setSelectedId(id);
    setHistoryLoading(true);
    setErr(null);
    try {
      const data = await apiGet<{ scanHistory: ScanHistoryRow[] }>(
        `/api/v1/monitoring/websites/${id}`
      );
      setScanHistory(data.scanHistory ?? []);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
      setScanHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function enableMonitoring(e: FormEvent) {
    e.preventDefault();
    if (!canManage || !websiteId.trim()) return;
    setErr(null);
    try {
      await apiSend("PUT", `/api/v1/monitoring/websites/${websiteId.trim()}`, {
        enabled: true,
        frequency,
        maxPages,
        crawlSite: true,
        randomizedOffsetMinutes: 90,
        dailyScanBudget: 1,
      });
      setMsg("Monitoring enabled. Next run scheduled with randomized offset.");
      await load();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    }
  }

  function markInFlightLocal(websiteIdLocal: string, scan: InFlightScan) {
    setTop((prev) =>
      prev.map((s) => (s.id === websiteIdLocal ? { ...s, inFlightScan: scan } : s))
    );
  }

  function clearInFlightLocal(websiteIdLocal: string) {
    setTop((prev) =>
      prev.map((s) => (s.id === websiteIdLocal ? { ...s, inFlightScan: null } : s))
    );
  }

  async function runNow(id: string) {
    if (!canManage) return;
    const site = top.find((s) => s.id === id);
    if (site?.inFlightScan && isInFlightScanStatus(site.inFlightScan.status)) return;
    if (runNowPending.has(id)) return;

    setErr(null);
    setRunNowPending((prev) => new Set(prev).add(id));
    try {
      const data = await apiSend<{ jobId: string; status: string }>(
        "POST",
        `/api/v1/monitoring/websites/${id}/run-now`,
        {}
      );
      markInFlightLocal(id, { id: data.jobId, status: data.status });
      setMsg(`Queued scan ${data.jobId}`);
      await load();
      if (selectedId === id) await openDomain(id);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
      await load().catch(() => {});
      if (selectedId === id) await openDomain(id).catch(() => {});
    } finally {
      setRunNowPending((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }

  async function cancelQueued(websiteIdLocal: string, jobId: string) {
    if (!canManage || cancelPending.has(jobId)) return;
    setErr(null);
    setCancelPending((prev) => new Set(prev).add(jobId));
    try {
      await apiSend<{ jobId: string; status: string }>(
        "POST",
        `/api/v1/monitoring/websites/${websiteIdLocal}/scan-jobs/${jobId}/cancel`,
        {}
      );
      clearInFlightLocal(websiteIdLocal);
      setMsg(`Cancelled queued scan ${jobId}`);
      await load();
      if (selectedId === websiteIdLocal) await openDomain(websiteIdLocal);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
      await load().catch(() => {});
      if (selectedId === websiteIdLocal) await openDomain(websiteIdLocal).catch(() => {});
    } finally {
      setCancelPending((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
    }
  }

  if (!loading && !canRead) {
    return (
      <PageShell background="threads" title="Portfolio monitoring">
        <ErrorAlert title="Not authorized">Monitoring read permission is required.</ErrorAlert>
      </PageShell>
    );
  }

  const selected = top.find((s) => s.id === selectedId) ?? null;

  return (
    <PageShell
      background="threads"
      title="Portfolio monitoring"
      description="Recurring checks for hosted sites. Signals help prioritize work — they are not a legal conformance claim."
    >
    <div ref={rootRef}>
      {err && <ErrorAlert>{err}</ErrorAlert>}
      {msg && <p className="muted">{msg}</p>}
      {loading && !summary ? <LoadingBlock label="Loading monitoring portfolio…" rows={3} /> : null}

      <PageTabs
        aria-label="Monitoring sections"
        value={monTab}
        onValueChange={setMonTab}
        tabs={[
          {
            id: "overview",
            label: "Overview",
            panel: (
              <>
                {summary ? (
                  <ul
                    className="mon-kpi-grid"
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit,minmax(9rem,1fr))",
                      gap: "0.75rem",
                      listStyle: "none",
                      padding: 0,
                      margin: 0,
                    }}
                  >
                    <li>
                      <strong>{summary.monitoredSites}</strong>
                      <div className="muted-sm">Monitored</div>
                    </li>
                    <li>
                      <strong>{summary.dueSoon}</strong>
                      <div className="muted-sm">Due ≤24h</div>
                    </li>
                    <li>
                      <strong>{summary.needingAttention}</strong>
                      <div className="muted-sm">Need attention</div>
                    </li>
                    <li>
                      <strong>{summary.openFindings}</strong>
                      <div className="muted-sm">Open findings</div>
                    </li>
                    <li>
                      <strong>{summary.pendingVerification}</strong>
                      <div className="muted-sm">Pending verify</div>
                    </li>
                    <li>
                      <strong>{summary.recentRegressions}</strong>
                      <div className="muted-sm">Sites w/ new findings*</div>
                    </li>
                    <li>
                      <strong>{summary.methodologyDriftComparisons30d}</strong>
                      <div className="muted-sm">Drift flags (30d)</div>
                    </li>
                  </ul>
                ) : null}
                <p className="muted-sm">* New findings with methodology drift are not counted as silent regressions.</p>
                {disclaimer ? <p className="muted-sm">{disclaimer}</p> : null}
              </>
            ),
          },
          {
            id: "attention",
            label: "Attention",
            badge: top.length || undefined,
            panel: (
              <>
                <h2 className="section-panel__title">Sites requiring attention</h2>
                <p className="muted-sm">
                  One row per canonical domain (www/apex/path variants are merged). Open a domain to see scan history.
                </p>
                <TableWrap>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr>
                        <th>Domain</th>
                        <th>Open</th>
                        <th>New*</th>
                        <th>Score</th>
                        <th>Next scan</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {top.map((s) => {
                        const label = s.domainName ?? s.name ?? s.baseUrl;
                        const active = selectedId === s.id;
                        const inFlight =
                          s.inFlightScan && isInFlightScanStatus(s.inFlightScan.status)
                            ? s.inFlightScan
                            : null;
                        const pendingStart = runNowPending.has(s.id);
                        const runBlocked = Boolean(inFlight) || pendingStart;
                        return (
                          <tr key={s.id} style={active ? { background: "rgba(0,0,0,0.04)" } : undefined}>
                            <td>
                              <button
                                type="button"
                                className="linkish"
                                style={{
                                  background: "none",
                                  border: "none",
                                  padding: 0,
                                  color: "inherit",
                                  textDecoration: "underline",
                                  cursor: "pointer",
                                  font: "inherit",
                                  textAlign: "left",
                                }}
                                onClick={() => void openDomain(s.id)}
                                aria-expanded={active}
                                aria-controls="mon-scan-history"
                              >
                                {label}
                              </button>
                              <div className="muted-sm">{s.baseUrl}</div>
                            </td>
                            <td>{s.openFindingCount}</td>
                            <td>{s.lastRegressionCount}</td>
                            <td>{s.lastHealthScore ?? "—"}</td>
                            <td className="muted-sm">
                              {s.nextScanAt ? new Date(s.nextScanAt).toLocaleString() : "—"}
                            </td>
                            <td>
                              <div className="mon-row-actions">
                                <Link className="mon-row-action" to={`/remediation?websiteId=${s.id}`}>
                                  Findings
                                </Link>
                                {canManage && (
                                  runBlocked ? (
                                    <span className="mon-row-action mon-row-action--status" aria-live="polite">
                                      {inFlight
                                        ? inFlightScanLabel(inFlight.status as InFlightScanStatus)
                                        : "Starting…"}
                                    </span>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      className="mon-row-action"
                                      onClick={() => void runNow(s.id)}
                                    >
                                      Run now
                                    </Button>
                                  )
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </TableWrap>
                {!top.length ? (
                  <EmptyState
                    title="Nothing needs attention right now"
                    description="Enable monitoring on hosted sites after a baseline scan exists."
                  />
                ) : null}

                {selectedId ? (
                  <section id="mon-scan-history" style={{ marginTop: "1.25rem" }} aria-live="polite">
                    <h3 className="section-panel__title">
                      Scan history
                      {selected ? ` — ${selected.domainName ?? selected.name ?? selected.baseUrl}` : ""}
                    </h3>
                    {historyLoading ? <LoadingBlock label="Loading scan history…" rows={2} /> : null}
                    {!historyLoading && !scanHistory.length ? (
                      <p className="muted-sm">No scan jobs linked to this domain yet.</p>
                    ) : null}
                    {!historyLoading && scanHistory.length > 0 ? (
                      <TableWrap>
                        <table style={{ width: "100%", borderCollapse: "collapse" }}>
                          <thead>
                            <tr>
                              <th>When</th>
                              <th>Status</th>
                              <th>Score</th>
                              <th>Issues</th>
                              <th>Target</th>
                              {canManage ? <th>Actions</th> : null}
                            </tr>
                          </thead>
                          <tbody>
                            {scanHistory.map((j) => (
                              <tr key={j.id}>
                                <td className="muted-sm">
                                  {new Date(j.createdAt).toLocaleString()}
                                </td>
                                <td>{j.status}</td>
                                <td>{j.report?.score ?? "—"}</td>
                                <td>{j.report?.issueCount ?? "—"}</td>
                                <td className="muted-sm" title={j.id}>
                                  {j.targetUrl}
                                </td>
                                {canManage ? (
                                  <td>
                                    {canCancelScanJob(j.status) ? (
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        className="mon-row-action"
                                        disabled={cancelPending.has(j.id)}
                                        onClick={() => void cancelQueued(selectedId, j.id)}
                                      >
                                        {cancelPending.has(j.id) ? "Cancelling…" : "Cancel"}
                                      </Button>
                                    ) : (
                                      <span className="muted-sm">—</span>
                                    )}
                                  </td>
                                ) : null}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </TableWrap>
                    ) : null}
                  </section>
                ) : null}
              </>
            ),
          },
          {
            id: "enable",
            label: "Enable",
            hidden: !canManage,
            panel: (
              <form onSubmit={(e) => void enableMonitoring(e)} className="stack" style={{ maxWidth: "28rem" }}>
                <h2 className="section-panel__title">Enable monitoring for a website</h2>
                <Field label="Website id" htmlFor="mon-website-id">
                  <Input
                    id="mon-website-id"
                    placeholder="Website id"
                    value={websiteId}
                    onChange={(e) => setWebsiteId(e.target.value)}
                    required
                  />
                </Field>
                <Field label="Frequency" htmlFor="mon-frequency">
                  <Select id="mon-frequency" value={frequency} onChange={(e) => setFrequency(e.target.value)}>
                    {["DAILY", "WEEKLY", "BIWEEKLY", "MONTHLY", "QUARTERLY"].map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Max pages / scan" htmlFor="mon-max-pages">
                  <Input
                    id="mon-max-pages"
                    type="number"
                    min={1}
                    max={100}
                    value={maxPages}
                    onChange={(e) => setMaxPages(Number(e.target.value))}
                  />
                </Field>
                <Button type="submit" variant="primary">
                  Save schedule
                </Button>
              </form>
            ),
          },
        ]}
      />
    </div>
    </PageShell>
  );
}
