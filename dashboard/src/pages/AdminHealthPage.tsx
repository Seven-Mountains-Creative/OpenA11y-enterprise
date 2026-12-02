import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext.js";
import { apiGet } from "../lib/api.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";
import { PageShell } from "../components/PageShell.js";
import { ErrorAlert } from "../components/ErrorAlert.js";
import { StaggerList } from "../components/motion/StaggerList.js";
import { TerminalLines } from "../components/motion/TerminalLines.js";
import { PageTabs } from "../components/ui/index.js";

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
  const [tab, setTab] = useState("status");

  useEffect(() => {
    if (!loading && allowed) {
      void apiGet<AdminHealth>("/api/v1/admin/health")
        .then(setData)
        .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    }
  }, [loading, allowed]);

  if (!loading && !allowed) {
    return (
      <PageShell background="terminal-grid" title="System health">
        <p className="muted">Super Admin required for operational health.</p>
      </PageShell>
    );
  }

  return (
    <PageShell
      background="terminal-grid"
      title="System health"
      description="Check databases, queues, and service status. This is an operator view — not a public uptime page."
    >
      <div ref={rootRef}>
        {err && <ErrorAlert>{err}</ErrorAlert>}
        {data ? (
          <PageTabs
            aria-label="Admin health sections"
            value={tab}
            onValueChange={setTab}
            tabs={[
              {
                id: "status",
                label: "Status",
                panel: (
                  <>
                    <TerminalLines
                      lines={[
                        data.ok ? "health.check status=OK" : "health.check status=DEGRADED",
                        `counts sites=${data.counts.websites} prospects=${data.counts.prospects} users=${data.counts.users}`,
                        `scans queued=${data.counts.scans.queued} active=${data.counts.scans.active} completed=${data.counts.scans.completed} failed=${data.counts.scans.failed}`,
                      ]}
                    />
                    <p>
                      Overall: <strong>{data.ok ? "OK" : "DEGRADED"}</strong>
                    </p>
                    <h2 className="section-panel__title">Checks</h2>
                    <StaggerList>
                      {Object.entries(data.checks).map(([k, v]) => (
                        <li key={k}>
                          {k}: {v.ok ? "ok" : "fail"} {v.detail ? `— ${v.detail}` : ""}
                        </li>
                      ))}
                    </StaggerList>
                    <h2 className="section-panel__title">Counts</h2>
                    <ul>
                      <li>Websites: {data.counts.websites}</li>
                      <li>Prospects: {data.counts.prospects}</li>
                      <li>Users: {data.counts.users}</li>
                      <li>
                        Scans q/a/c/f: {data.counts.scans.queued}/{data.counts.scans.active}/
                        {data.counts.scans.completed}/{data.counts.scans.failed}
                      </li>
                    </ul>
                  </>
                ),
              },
              {
                id: "queues",
                label: "Queues",
                panel: (
                  <>
                    <h2 className="section-panel__title">Queue depth</h2>
                    <StaggerList>
                      {Object.entries(data.queueDepth).map(([k, v]) => (
                        <li key={k}>
                          {k}: {v ?? "n/a"}
                        </li>
                      ))}
                    </StaggerList>
                  </>
                ),
              },
              {
                id: "config",
                label: "Config",
                panel: (
                  <>
                    <h2 className="section-panel__title">Config surfaces (env-driven)</h2>
                    <pre className="admin-config-pre">{JSON.stringify(data.config, null, 2)}</pre>
                  </>
                ),
              },
            ]}
          />
        ) : null}
      </div>
    </PageShell>
  );
}
