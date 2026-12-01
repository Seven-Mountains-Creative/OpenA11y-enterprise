import { FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext.js";
import { apiGet, apiSend } from "../lib/api.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";

interface PortfolioSummary {
  monitoredSites: number;
  dueSoon: number;
  needingAttention: number;
  openFindings: number;
  pendingVerification: number;
  recentRegressions: number;
  methodologyDriftComparisons30d: number;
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

  useEffect(() => {
    if (!loading && canRead) {
      void load().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    }
  }, [loading, canRead]);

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

  async function runNow(id: string) {
    if (!canManage) return;
    try {
      const data = await apiSend<{ jobId: string }>("POST", `/api/v1/monitoring/websites/${id}/run-now`, {});
      setMsg(`Queued scan ${data.jobId}`);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    }
  }

  if (!loading && !canRead) {
    return <p className="muted">Monitoring read permission required.</p>;
  }

  return (
    <div ref={rootRef} className="page">
      <header className="page-header">
        <h1>Portfolio monitoring</h1>
        <p className="lede">
          Recurring accessibility scans with queue budgets. Heuristic signals only — not legal
          conformance.
        </p>
      </header>

      {summary && (
        <ul style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(9rem,1fr))", gap: "0.75rem", listStyle: "none", padding: 0 }}>
          <li><strong>{summary.monitoredSites}</strong><div className="muted-sm">Monitored</div></li>
          <li><strong>{summary.dueSoon}</strong><div className="muted-sm">Due ≤24h</div></li>
          <li><strong>{summary.needingAttention}</strong><div className="muted-sm">Need attention</div></li>
          <li><strong>{summary.openFindings}</strong><div className="muted-sm">Open findings</div></li>
          <li><strong>{summary.pendingVerification}</strong><div className="muted-sm">Pending verify</div></li>
          <li><strong>{summary.recentRegressions}</strong><div className="muted-sm">Sites w/ new findings*</div></li>
          <li><strong>{summary.methodologyDriftComparisons30d}</strong><div className="muted-sm">Drift flags (30d)</div></li>
        </ul>
      )}
      <p className="muted-sm">* New findings with methodology drift are not counted as silent regressions.</p>
      {disclaimer && <p className="muted-sm">{disclaimer}</p>}

      {canManage && (
        <form onSubmit={(e) => void enableMonitoring(e)} style={{ margin: "1.5rem 0", display: "grid", gap: "0.5rem", maxWidth: "28rem" }}>
          <h2>Enable monitoring for a website</h2>
          <input
            placeholder="Website id"
            value={websiteId}
            onChange={(e) => setWebsiteId(e.target.value)}
            required
          />
          <label>
            Frequency
            <select value={frequency} onChange={(e) => setFrequency(e.target.value)}>
              {["DAILY", "WEEKLY", "BIWEEKLY", "MONTHLY", "QUARTERLY"].map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </label>
          <label>
            Max pages / scan
            <input
              type="number"
              min={1}
              max={100}
              value={maxPages}
              onChange={(e) => setMaxPages(Number(e.target.value))}
            />
          </label>
          <button type="submit">Save schedule</button>
        </form>
      )}

      <h2>Sites requiring attention</h2>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th>Site</th>
            <th>Open</th>
            <th>New*</th>
            <th>Score</th>
            <th>Next scan</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {top.map((s) => (
            <tr key={s.id}>
              <td>
                {s.domainName ?? s.name ?? s.baseUrl}
                <div className="muted-sm">{s.id}</div>
              </td>
              <td>{s.openFindingCount}</td>
              <td>{s.lastRegressionCount}</td>
              <td>{s.lastHealthScore ?? "—"}</td>
              <td className="muted-sm">{s.nextScanAt ? new Date(s.nextScanAt).toLocaleString() : "—"}</td>
              <td style={{ display: "flex", gap: "0.35rem" }}>
                <Link to={`/remediation?websiteId=${s.id}`}>Findings</Link>
                {canManage && (
                  <button type="button" className="btn-ghost" onClick={() => void runNow(s.id)}>
                    Run now
                  </button>
                )}
              </td>
            </tr>
          ))}
          {!top.length && (
            <tr>
              <td colSpan={6} className="muted">
                No attention signals yet. Enable monitoring on hosted sites after a scan baseline exists.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {err && <p className="error">{err}</p>}
      {msg && <p className="muted">{msg}</p>}
    </div>
  );
}
