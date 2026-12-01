import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  OPPORTUNITY_STATUSES,
  OPPORTUNITY_STATUS_LABELS,
  type OpportunityStatus,
  type ServiceRecommendation,
} from "@global-wcag/shared";
import { useAuth } from "../context/AuthContext.js";
import { apiGet, apiSend } from "../lib/api.js";
import { downloadJobPdf } from "../lib/scanner.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";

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
  const [opp, setOpp] = useState<OpportunityDetail | null>(null);
  const [status, setStatus] = useState<OpportunityStatus>("NEW_PROSPECT");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useGsapReveal(rootRef, [opp?.id]);

  async function load() {
    const data = await apiGet<{ opportunity: OpportunityDetail }>(
      `/api/v1/sales/opportunities/${opportunityId}`
    );
    setOpp(data.opportunity);
    setStatus(data.opportunity.status);
    setNotes(data.opportunity.notes ?? "");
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
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    }
  }

  if (!can("sales:opportunity")) {
    return <p className="err-text">Not authorized</p>;
  }

  if (!opp) {
    return <p className="muted">{err ?? "Loading opportunity…"}</p>;
  }

  const recs = (opp.recommendedServices ?? []) as ServiceRecommendation[];

  return (
    <div ref={rootRef}>
      <p className="muted-sm">
        <Link to="/sales">← Sales portal</Link>
      </p>
      <h1>{opp.prospect.businessName}</h1>
      <p className="muted">{opp.prospect.websiteUrl}</p>
      <div className="callout">
        Service recommendations below are scoping hints from automated findings — not lawsuit probabilities or legal
        conclusions.
      </div>
      {err && <p className="err-text">{err}</p>}
      {msg && <p className="muted">{msg}</p>}

      <form className="card stack" onSubmit={onSave}>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value as OpportunityStatus)}>
            {OPPORTUNITY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {OPPORTUNITY_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Notes
          <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        {opp.pricingEstimateCents != null ? (
          <p className="muted-sm">
            Pricing estimate: ${(opp.pricingEstimateCents / 100).toFixed(2)} —{" "}
            {opp.pricingNote || "Estimate only — not a quote or contract."}
          </p>
        ) : (
          <p className="muted-sm">No pricing estimate set (requires sales:pricing_config).</p>
        )}
        <button type="submit">Update opportunity</button>
      </form>

      <div className="card">
        <h3>Scan & reports</h3>
        <p className="muted-sm">
          Job {opp.scanJobId ?? "—"} · {opp.scanJob?.status ?? "n/a"} · score {opp.scanJob?.report?.score ?? "—"} ·
          email {opp.scanJob?.report?.emailStatus ?? "—"}
        </p>
        {opp.scanJobId ? (
          <div className="row">
            <button type="button" onClick={() => void downloadJobPdf(opp.scanJobId!, "executive")}>
              Executive PDF
            </button>
            <button type="button" onClick={() => void downloadJobPdf(opp.scanJobId!, "technical")}>
              Technical PDF
            </button>
            <button type="button" className="btn-ghost" onClick={() => void refreshRecs()}>
              Sync recommendations from scan
            </button>
          </div>
        ) : null}
        <p className="muted-sm">
          Prospect contact {opp.prospect.contactEmail || "(none)"} is never used for automatic report delivery.
        </p>
      </div>

      <div className="card">
        <h3>Evidence-based service categories</h3>
        {recs.length === 0 ? (
          <p className="muted-sm">No recommendations yet — complete a scan and sync.</p>
        ) : (
          <ul className="registry-list">
            {recs.map((r) => (
              <li key={r.category}>
                <strong>{r.label}</strong> ({r.findingCount} finding(s))
                <div className="muted-sm">{r.rationale}</div>
                {r.relatedCriteria.length ? (
                  <div className="muted-sm">Criteria: {r.relatedCriteria.join(", ")}</div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
