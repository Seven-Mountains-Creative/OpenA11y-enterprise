import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { FINDING_STATUS_LABELS, type FindingWorkflowStatusId } from "@global-wcag/shared";
import { useAuth } from "../context/AuthContext.js";
import { apiGet, apiSend } from "../lib/api.js";
import { canAccessInventory, canAccessMonitoring } from "../lib/nav-access.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";
import { PageShell } from "../components/PageShell.js";
import { ErrorAlert } from "../components/ErrorAlert.js";
import { StaggerList } from "../components/motion/StaggerList.js";
import { EmptyState } from "../components/EmptyState.js";
import { Button, Field, PageTabs, Select, Textarea } from "../components/ui/index.js";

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
  const { can, loading, providers, user } = useAuth();
  const [params] = useSearchParams();
  const rootRef = useRef<HTMLDivElement>(null);
  useGsapReveal(rootRef, []);

  const canRead = can("remediation:read") || providers?.allowDevOpenAuth;
  const canManage = can("remediation:manage") || providers?.allowDevOpenAuth;
  const navAccess = {
    can,
    allowDevOpenAuth: providers?.allowDevOpenAuth,
    hasRealUser: Boolean(user) && user?.id !== "dev-open-auth",
  };
  const backToMonitoring = canAccessMonitoring(navAccess);
  const backToInventory = canAccessInventory(navAccess);

  const [findings, setFindings] = useState<FindingRow[]>([]);
  const [selected, setSelected] = useState<FindingDetail | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [patchStatus, setPatchStatus] = useState<FindingWorkflowStatusId>("IN_REVIEW");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [remTab, setRemTab] = useState("findings");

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
    setRemTab("detail");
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

  const findingsEyebrow =
    backToMonitoring || backToInventory ? (
      <>
        {backToMonitoring ? <Link to="/monitoring">← Back to Monitoring</Link> : null}
        {backToMonitoring && backToInventory ? " · " : null}
        {backToInventory ? (
          <Link to="/inventory">{backToMonitoring ? "Hosted sites" : "← Back to Hosted sites"}</Link>
        ) : null}
      </>
    ) : undefined;

  if (!loading && !canRead) {
    return (
      <PageShell background="waves" title="Findings" eyebrow={findingsEyebrow}>
        <p className="muted">Findings read permission required.</p>
      </PageShell>
    );
  }

  return (
    <PageShell
      background="waves"
      title="Findings"
      eyebrow={findingsEyebrow}
      description="Track open issues across scans, update remediation status, and queue verification. OpenA11y never changes client websites for you."
    >
    <div ref={rootRef}>
      {err && <ErrorAlert>{err}</ErrorAlert>}
      {msg && <p className="muted">{msg}</p>}

      <PageTabs
        aria-label="Findings sections"
        value={remTab}
        onValueChange={setRemTab}
        tabs={[
          {
            id: "findings",
            label: "Findings",
            badge: findings.length || undefined,
            panel: (
              <>
                <div style={{ display: "flex", gap: "0.75rem", marginBottom: "1rem", flexWrap: "wrap" }}>
                  <Field label="Status filter" htmlFor="rem-status-filter">
                    <Select
                      id="rem-status-filter"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                    >
                      <option value="">All active-ish</option>
                      {Object.entries(FINDING_STATUS_LABELS).map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {websiteId ? <span className="muted-sm">Filtered to website {websiteId}</span> : null}
                </div>
                <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                  {findings.map((f) => (
                    <li key={f.id} style={{ borderBottom: "1px solid var(--border-subtle)", padding: "0.6rem 0" }}>
                      <Button type="button" variant="ghost" onClick={() => void openFinding(f.id)}>
                        <strong>{f.summary ?? f.ruleId}</strong>
                      </Button>
                      <div className="muted-sm">
                        {f.website.domainName ?? f.website.baseUrl} · {FINDING_STATUS_LABELS[f.status]} · {f.impact}
                      </div>
                    </li>
                  ))}
                  {!findings.length ? (
                    <li>
                      <EmptyState
                        title="No findings yet"
                        description="Run a scan on a monitored site to populate remediation."
                      />
                    </li>
                  ) : null}
                </ul>
              </>
            ),
          },
          {
            id: "detail",
            label: "Detail",
            badge: selected ? "Open" : undefined,
            panel: !selected ? (
              <EmptyState title="Select a finding" description="Open a row from the Findings tab." />
            ) : (
              <>
                <h2 className="section-panel__title">{selected.summary}</h2>
                <p className="muted-sm">
                  {selected.pageUrl}
                  <br />
                  Fingerprint: {selected.fingerprint}
                </p>

                {canManage ? (
                  <form onSubmit={(e) => void savePatch(e)} className="stack" style={{ marginTop: "0.75rem" }}>
                    <Field label="Status" htmlFor="rem-patch-status">
                      <Select
                        id="rem-patch-status"
                        value={patchStatus}
                        onChange={(e) => setPatchStatus(e.target.value as FindingWorkflowStatusId)}
                      >
                        {Object.entries(FINDING_STATUS_LABELS).map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Documented reason (required for exception / false positive)" htmlFor="rem-reason">
                      <Textarea id="rem-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
                    </Field>
                    <Field label="Remediation notes" htmlFor="rem-notes">
                      <Textarea id="rem-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
                    </Field>
                    <div className="row">
                      <Button type="submit" variant="primary">
                        Save
                      </Button>
                      <Button type="button" onClick={() => void verifyScan()}>
                        Queue verification scan
                      </Button>
                    </div>
                  </form>
                ) : null}

                <h3 className="section-panel__title" style={{ marginTop: "1.25rem" }}>
                  Status history
                </h3>
                <ul className="muted-sm">
                  {selected.history.map((h) => (
                    <li key={h.id}>
                      {h.fromStatus ?? "—"} → {h.toStatus} · {new Date(h.createdAt).toLocaleString()}
                      {h.reason ? ` — ${h.reason}` : ""}
                    </li>
                  ))}
                </ul>

                <h3 className="section-panel__title">Comments</h3>
                <ul>
                  {selected.comments.map((c) => (
                    <li key={c.id}>
                      <span className="muted-sm">
                        {c.author?.email ?? "system"} · {new Date(c.createdAt).toLocaleString()}
                      </span>
                      <div>{c.body}</div>
                    </li>
                  ))}
                </ul>
                {canManage ? (
                  <form onSubmit={(e) => void addComment(e)} className="stack">
                    <Textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} required />
                    <Button type="submit" variant="primary">
                      Add comment
                    </Button>
                  </form>
                ) : null}

                <h3 className="section-panel__title">Scan occurrences</h3>
                <ul className="muted-sm">
                  {selected.occurrences.map((o) => (
                    <li key={o.id}>
                      {o.present ? "Present" : "Absent"} on {o.scanJobId} ·{" "}
                      {new Date(o.createdAt).toLocaleString()}
                    </li>
                  ))}
                </ul>
              </>
            ),
          },
        ]}
      />
    </div>
    </PageShell>
  );
}
