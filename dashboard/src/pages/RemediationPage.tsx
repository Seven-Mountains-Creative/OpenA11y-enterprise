import { FormEvent, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FINDING_STATUS_LABELS, type FindingWorkflowStatusId } from "@global-wcag/shared";
import { useAuth } from "../context/AuthContext.js";
import { apiGet, apiSend } from "../lib/api.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";

interface FindingRow {
  id: string;
  fingerprint: string;
  pageUrl: string | null;
  wcagCriterion: string | null;
  ruleId: string | null;
  impact: string | null;
  summary: string | null;
  status: FindingWorkflowStatusId;
  dueAt: string | null;
  documentedReason: string | null;
  remediationNotes: string | null;
  website: { id: string; domainName: string | null; name: string | null; baseUrl: string };
  assignedTo: { id: string; email: string; name: string | null } | null;
}

interface FindingDetail extends FindingRow {
  history: { id: string; fromStatus: string | null; toStatus: string; reason: string | null; createdAt: string }[];
  comments: { id: string; body: string; createdAt: string; author: { email: string } | null }[];
  occurrences: { id: string; present: boolean; scanJobId: string; createdAt: string }[];
}

export function RemediationPage() {
  const { can, loading, providers } = useAuth();
  const [params] = useSearchParams();
  const rootRef = useRef<HTMLDivElement>(null);
  useGsapReveal(rootRef, []);

  const canRead = can("remediation:read") || providers?.allowDevOpenAuth;
  const canManage = can("remediation:manage") || providers?.allowDevOpenAuth;

  const [findings, setFindings] = useState<FindingRow[]>([]);
  const [selected, setSelected] = useState<FindingDetail | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [patchStatus, setPatchStatus] = useState<FindingWorkflowStatusId>("IN_REVIEW");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");

  const websiteId = params.get("websiteId") ?? undefined;

  async function loadList() {
    const q = new URLSearchParams({ pageSize: "50" });
    if (websiteId) q.set("websiteId", websiteId);
    if (statusFilter) q.set("status", statusFilter);
    const data = await apiGet<{ findings: FindingRow[] }>(`/api/v1/remediation/findings?${q}`);
    setFindings(data.findings);
  }

  async function openFinding(id: string) {
    const data = await apiGet<{ finding: FindingDetail }>(`/api/v1/remediation/findings/${id}`);
    setSelected(data.finding);
    setPatchStatus(data.finding.status);
    setReason(data.finding.documentedReason ?? "");
    setNotes(data.finding.remediationNotes ?? "");
  }

  useEffect(() => {
    if (!loading && canRead) {
      void loadList().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, canRead, websiteId, statusFilter]);

  async function savePatch(e: FormEvent) {
    e.preventDefault();
    if (!selected || !canManage) return;
    setErr(null);
    try {
      await apiSend("PATCH", `/api/v1/remediation/findings/${selected.id}`, {
        status: patchStatus,
        documentedReason: reason || undefined,
        remediationNotes: notes || null,
      });
      setMsg("Finding updated");
      await openFinding(selected.id);
      await loadList();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    }
  }

  async function addComment(e: FormEvent) {
    e.preventDefault();
    if (!selected || !canManage || !comment.trim()) return;
    await apiSend("POST", `/api/v1/remediation/findings/${selected.id}/comments`, { body: comment });
    setComment("");
    await openFinding(selected.id);
  }

  async function verifyScan() {
    if (!selected || !canManage) return;
    try {
      const data = await apiSend<{ jobId: string; note: string }>(
        "POST",
        `/api/v1/remediation/findings/${selected.id}/verify-scan`,
        {}
      );
      setMsg(`Verification queued ${data.jobId}. ${data.note}`);
      await openFinding(selected.id);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    }
  }

  if (!loading && !canRead) {
    return <p className="muted">Remediation read permission required.</p>;
  }

  return (
    <div ref={rootRef} className="page">
      <header className="page-header">
        <h1>Development remediation</h1>
        <p className="lede">
          Track findings across scans. Exceptions and false positives require a documented reason.
          The platform never modifies client websites automatically.
        </p>
      </header>

      <div style={{ display: "flex", gap: "0.75rem", marginBottom: "1rem", flexWrap: "wrap" }}>
        <label>
          Status filter
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All active-ish</option>
            {Object.entries(FINDING_STATUS_LABELS).map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </label>
        {websiteId && <span className="muted-sm">Filtered to website {websiteId}</span>}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(16rem,1fr) minmax(18rem,1.2fr)", gap: "1.5rem" }}>
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {findings.map((f) => (
            <li key={f.id} style={{ borderBottom: "1px solid var(--border,#333)", padding: "0.6rem 0" }}>
              <button type="button" className="btn-ghost" onClick={() => void openFinding(f.id)}>
                <strong>{f.summary ?? f.ruleId}</strong>
              </button>
              <div className="muted-sm">
                {f.website.domainName ?? f.website.baseUrl} · {FINDING_STATUS_LABELS[f.status]} ·{" "}
                {f.impact}
              </div>
            </li>
          ))}
          {!findings.length && <li className="muted">No findings yet — run a scan on a monitored site.</li>}
        </ul>

        <div>
          {!selected && <p className="muted">Select a finding.</p>}
          {selected && (
            <>
              <h2>{selected.summary}</h2>
              <p className="muted-sm">
                {selected.pageUrl}
                <br />
                Fingerprint: {selected.fingerprint}
              </p>

              {canManage && (
                <form onSubmit={(e) => void savePatch(e)} style={{ display: "grid", gap: "0.5rem" }}>
                  <label>
                    Status
                    <select
                      value={patchStatus}
                      onChange={(e) => setPatchStatus(e.target.value as FindingWorkflowStatusId)}
                    >
                      {Object.entries(FINDING_STATUS_LABELS).map(([id, label]) => (
                        <option key={id} value={id}>{label}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Documented reason (required for exception / false positive)
                    <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
                  </label>
                  <label>
                    Remediation notes
                    <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
                  </label>
                  <button type="submit">Save</button>
                  <button type="button" onClick={() => void verifyScan()}>
                    Queue verification scan
                  </button>
                </form>
              )}

              <h3>Status history</h3>
              <ul className="muted-sm">
                {selected.history.map((h) => (
                  <li key={h.id}>
                    {h.fromStatus ?? "—"} → {h.toStatus} · {new Date(h.createdAt).toLocaleString()}
                    {h.reason ? ` — ${h.reason}` : ""}
                  </li>
                ))}
              </ul>

              <h3>Comments</h3>
              <ul>
                {selected.comments.map((c) => (
                  <li key={c.id}>
                    <span className="muted-sm">{c.author?.email ?? "system"} · {new Date(c.createdAt).toLocaleString()}</span>
                    <div>{c.body}</div>
                  </li>
                ))}
              </ul>
              {canManage && (
                <form onSubmit={(e) => void addComment(e)}>
                  <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} required />
                  <button type="submit">Add comment</button>
                </form>
              )}

              <h3>Scan occurrences</h3>
              <ul className="muted-sm">
                {selected.occurrences.map((o) => (
                  <li key={o.id}>
                    {o.present ? "Present" : "Absent"} on {o.scanJobId} ·{" "}
                    {new Date(o.createdAt).toLocaleString()}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      {err && <p className="error">{err}</p>}
      {msg && <p className="muted">{msg}</p>}
    </div>
  );
}
