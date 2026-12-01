import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext.js";
import { apiGet } from "../lib/api.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";

interface AdminHealth {
  ok: boolean;
  checks: Record<string, { ok: boolean; detail?: string }>;
  counts: {
    websites: number;
    prospects: number;
    users: number;
    scans: { queued: number; active: number; completed: number; failed: number };
  };
  queueDepth: Record<string, number | null>;
  config: Record<string, unknown>;
}

export function AdminHealthPage() {
  const { can, loading, providers } = useAuth();
  const rootRef = useRef<HTMLDivElement>(null);
  useGsapReveal(rootRef, []);
  const allowed = can("admin:system") || providers?.allowDevOpenAuth;
  const [data, setData] = useState<AdminHealth | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && allowed) {
      void apiGet<AdminHealth>("/api/v1/admin/health")
        .then(setData)
        .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    }
  }, [loading, allowed]);

  if (!loading && !allowed) {
    return <p className="muted">Super Admin required for operational health.</p>;
  }

  return (
    <div ref={rootRef} className="page">
      <header className="page-header">
        <h1>Admin health</h1>
        <p className="lede">
          Dependency and queue visibility for operators. Not a substitute for external uptime
          monitoring.
        </p>
      </header>
      {err && <p className="error">{err}</p>}
      {data && (
        <>
          <p>
            Overall: <strong>{data.ok ? "OK" : "DEGRADED"}</strong>
          </p>
          <h2>Checks</h2>
          <ul>
            {Object.entries(data.checks).map(([k, v]) => (
              <li key={k}>
                {k}: {v.ok ? "ok" : "fail"} {v.detail ? `— ${v.detail}` : ""}
              </li>
            ))}
          </ul>
          <h2>Counts</h2>
          <ul>
            <li>Websites: {data.counts.websites}</li>
            <li>Prospects: {data.counts.prospects}</li>
            <li>Users: {data.counts.users}</li>
            <li>
              Scans q/a/c/f: {data.counts.scans.queued}/{data.counts.scans.active}/
              {data.counts.scans.completed}/{data.counts.scans.failed}
            </li>
          </ul>
          <h2>Queue depth</h2>
          <ul>
            {Object.entries(data.queueDepth).map(([k, v]) => (
              <li key={k}>
                {k}: {v ?? "n/a"}
              </li>
            ))}
          </ul>
          <h2>Config surfaces (env-driven)</h2>
          <pre style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(data.config, null, 2)}</pre>
        </>
      )}
    </div>
  );
}
