import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  OPPORTUNITY_STATUS_LABELS,
  SCAN_PRESET_META,
  SCAN_PRESETS,
  type AccessibilityStandard,
  type OpportunityStatus,
  type ScanPhase,
  type ScanPresetId,
} from "@global-wcag/shared";
import { useAuth } from "../context/AuthContext.js";
import { apiGet, apiRoot, apiSend } from "../lib/api.js";
import { downloadJobPdf } from "../lib/scanner.js";
import { ScanActivityLog, type LogEntry } from "../components/ScanActivityLog.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";
import { useScanStatus } from "../context/ScanStatusContext.js";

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

export function SalesPortalPage() {
  const { user, can, loading } = useAuth();
  const rootRef = useRef<HTMLDivElement>(null);
  useGsapReveal(rootRef, [user?.id]);

  const [websiteUrl, setWebsiteUrl] = useState("https://example.com");
  const [businessName, setBusinessName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [industry, setIndustry] = useState("");
  const [territory, setTerritory] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [preset, setPreset] = useState<ScanPresetId>("STANDARD_SALES");
  const [standard, setStandard] = useState<AccessibilityStandard>("WCAG22_AA");
  const [customMaxPages, setCustomMaxPages] = useState(80);
  const [ack, setAck] = useState(false);
  const [emailToRep, setEmailToRep] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [lastJobId, setLastJobId] = useState<string | null>(null);
  const [lastOppId, setLastOppId] = useState<string | null>(null);
  const [opportunities, setOpportunities] = useState<OpportunityRow[]>([]);
  const { setScanning, setPhase } = useScanStatus();

  const canScan = can("scan:create") && can("sales:prospect");
  const canCustom =
    can("admin:system") || user?.role === "DEVELOPMENT_TEAM" || user?.id === "dev-open-auth";

  const presets = useMemo(
    () => SCAN_PRESETS.filter((p) => p !== "CUSTOM" || canCustom),
    [canCustom]
  );

  async function loadOpportunities() {
    if (!can("sales:opportunity")) return;
    const data = await apiGet<{ opportunities: OpportunityRow[] }>("/api/v1/sales/opportunities");
    setOpportunities(data.opportunities);
  }

  useEffect(() => {
    if (!loading && user && can("sales:opportunity")) {
      void loadOpportunities().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user?.id]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canScan) {
      setErr("Your role cannot launch sales scans.");
      return;
    }
    if (!ack) {
      setErr("Authorization acknowledgement is required.");
      return;
    }
    setBusy(true);
    setErr(null);
    setLogs([]);
    setLastJobId(null);
    setScanning(true, { phase: "starting", message: websiteUrl });
    try {
      const created = await apiSend<{
        jobId: string;
        opportunityId: string;
        prospectId: string;
      }>("POST", "/api/v1/sales/scans", {
        websiteUrl,
        businessName: businessName.trim(),
        contactName: contactName.trim() || null,
        contactEmail: contactEmail.trim() || null,
        industry: industry.trim() || null,
        territory: territory.trim() || null,
        internalNotes: internalNotes.trim() || null,
        preset,
        accessibilityStandard: standard,
        emailReportToRep: emailToRep,
        authorizedAcknowledgement: true,
        customMaxPages: preset === "CUSTOM" ? customMaxPages : undefined,
      });

      setLastJobId(created.jobId);
      setLastOppId(created.opportunityId);
      setLogs([
        {
          kind: "line",
          text: `Sales job ${created.jobId} queued for prospect ${created.prospectId}`,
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
      await loadOpportunities();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
      setScanning(false);
    }
  }

  if (loading) {
    return <p className="muted">Loading session…</p>;
  }

  if (!user) {
    return (
      <div className="card">
        <h1>Sales portal</h1>
        <p>
          Sign in required. <Link to="/login">Sign in</Link>
        </p>
      </div>
    );
  }

  if (!can("sales:prospect") && !can("sales:opportunity")) {
    return (
      <div className="card">
        <h1>Sales portal</h1>
        <p className="err-text">Your role ({user.role}) cannot access sales prospects.</p>
      </div>
    );
  }

  return (
    <div ref={rootRef}>
      <h1>Sales portal</h1>
      <div className="callout">
        <strong>Methodology.</strong> Automated scans assist WCAG 2.2 evaluation and are not a legal conformance
        certificate. Prospect contact emails never receive report PDFs automatically — delivery goes to your account
        email ({user.email}) when enabled.
      </div>

      {canScan ? (
        <form className="card stack" onSubmit={onSubmit}>
          <h3>New sales scan</h3>
          <label>
            Website URL
            <input required value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} />
          </label>
          <label>
            Business name
            <input required value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
          </label>
          <div className="row row--stretch">
            <label className="grow">
              Prospect contact name (optional)
              <input value={contactName} onChange={(e) => setContactName(e.target.value)} />
            </label>
            <label className="grow">
              Prospect contact email (optional — never auto-emailed reports)
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="prospect@example.com"
              />
            </label>
          </div>
          <p className="muted-sm" style={{ margin: 0 }}>
            Sales rep (auto): <strong>{user.name || user.email}</strong> · role {user.role}
          </p>
          <div className="row row--stretch">
            <label className="grow">
              Market / territory
              <input
                value={territory}
                onChange={(e) => setTerritory(e.target.value)}
                placeholder="e.g. Mid-Atlantic"
              />
            </label>
            <label className="grow">
              Industry
              <input value={industry} onChange={(e) => setIndustry(e.target.value)} />
            </label>
          </div>
          <label>
            Internal notes
            <textarea rows={3} value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} />
          </label>
          <div className="row row--stretch">
            <label className="grow">
              Scan preset
              <select value={preset} onChange={(e) => setPreset(e.target.value as ScanPresetId)}>
                {presets.map((p) => (
                  <option key={p} value={p}>
                    {SCAN_PRESET_META[p].label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grow">
              Accessibility standard
              <select
                value={standard}
                onChange={(e) => setStandard(e.target.value as AccessibilityStandard)}
              >
                <option value="WCAG22_A">WCAG 2.2 A</option>
                <option value="WCAG22_AA">WCAG 2.2 AA</option>
                <option value="WCAG22_AAA">WCAG 2.2 AAA</option>
              </select>
            </label>
          </div>
          <p className="muted-sm">{SCAN_PRESET_META[preset].description}</p>
          {preset === "CUSTOM" ? (
            <label>
              Custom max pages
              <input
                type="number"
                min={1}
                max={500}
                value={customMaxPages}
                onChange={(e) => setCustomMaxPages(Number(e.target.value) || 80)}
              />
            </label>
          ) : null}
          <label className="row" style={{ alignItems: "center", gap: "0.5rem" }}>
            <input type="checkbox" checked={emailToRep} onChange={(e) => setEmailToRep(e.target.checked)} />
            Email report PDFs to me ({user.email}) when complete
          </label>
          <label className="row" style={{ alignItems: "flex-start", gap: "0.5rem" }}>
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} required />
            <span>
              I confirm I am authorized to scan this website and that findings will be used for remediation scoping —
              not as a legal scare claim.
            </span>
          </label>
          {err ? <p className="err-text">{err}</p> : null}
          <button type="submit" disabled={busy || !ack}>
            {busy ? "Scanning…" : "Launch sales scan"}
          </button>
        </form>
      ) : (
        <div className="card">
          <p className="muted">
            Read-only viewers cannot launch scans. You can still review shared reports if permitted.
          </p>
        </div>
      )}

      {(busy || logs.length > 0) && (
        <div className="activity-log-wrap">
          <ScanActivityLog entries={logs} />
        </div>
      )}

      {lastJobId ? (
        <div className="card row">
          <button type="button" onClick={() => void downloadJobPdf(lastJobId, "executive")}>
            Executive PDF
          </button>
          <button type="button" onClick={() => void downloadJobPdf(lastJobId, "technical")}>
            Technical PDF
          </button>
          {lastOppId ? (
            <Link className="btn-ghost" to={`/sales/opportunities/${lastOppId}`}>
              Open opportunity
            </Link>
          ) : null}
        </div>
      ) : null}

      <div className="card">
        <h3>Opportunities</h3>
        {opportunities.length === 0 ? (
          <p className="muted-sm">No opportunities yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Business</th>
                <th>Status</th>
                <th>Scan</th>
                <th>Score</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {opportunities.map((o) => (
                <tr key={o.id}>
                  <td>
                    <div>{o.prospect.businessName}</div>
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
        )}
      </div>
    </div>
  );
}

async function waitJobWithLogs(
  jobId: string,
  onProgress: (phase: ScanPhase, message: string) => void
): Promise<void> {
  let delay = 1000;
  for (;;) {
    const res = await fetch(`${apiRoot()}/api/v1/scans/${jobId}`, { credentials: "include" });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as { error?: string }).error ?? res.statusText);
    }
    const job = (await res.json()) as {
      status: string;
      progressPhase?: ScanPhase;
      progressMessage?: string;
      errorMessage?: string;
    };
    onProgress(job.progressPhase ?? "init", job.progressMessage ?? job.status);
    if (job.status === "COMPLETED") return;
    if (job.status === "FAILED" || job.status === "CANCELLED") {
      throw new Error(job.errorMessage ?? `Scan ${job.status.toLowerCase()}`);
    }
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(4000, delay + 250);
  }
}
