import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext.js";
import { apiGet, apiSend } from "../lib/api.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";
import { PageShell } from "../components/PageShell.js";
import { ErrorAlert } from "../components/ErrorAlert.js";
import { EmptyState } from "../components/EmptyState.js";
import { LoadingBlock } from "../components/LoadingBlock.js";
import { TableWrap } from "../components/TableWrap.js";
import { Button, Checkbox, Input, PageTabs } from "../components/ui/index.js";

interface InventoryItem {
  id: string;
  domain: string | null;
  title: string | null;
  baseUrl: string;
  server: { id: string; displayName: string; hostname: string; useMock: boolean } | null;
  subscription: string | null;
  hostingStatus: string;
  archived: boolean;
  monitoringEnabled: boolean;
  scanFrequency: string;
  lastScanAt: string | null;
  nextScanAt: string | null;
  healthScore: number | null;
  openFindingCount?: number;
  lastRegressionCount?: number;
  severity: {
    critical: number | null;
    serious: number | null;
    moderate: number | null;
    minor: number | null;
  };
  assignedDeveloper: { id: string; email: string; name: string | null } | null;
  market: { id: string; name: string; code: string | null } | null;
  tags: string[];
  hasWordpress: boolean | null;
  isAlias: boolean;
}

export function InventoryPage() {
  const { can, loading, providers } = useAuth();
  const rootRef = useRef<HTMLDivElement>(null);
  useGsapReveal(rootRef, []);

  const [q, setQ] = useState("");
  const [invTab, setInvTab] = useState("sites");
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pageSize = 25;

  const canRead =
    can("plesk:inventory:read") || providers?.allowDevOpenAuth;
  const canManage =
    can("plesk:inventory:manage") || providers?.allowDevOpenAuth;

  const load = useCallback(async () => {
    if (!canRead) return;
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      sort: "domainName",
      order: "asc",
    });
    if (q.trim()) params.set("q", q.trim());
    const data = await apiGet<{ total: number; items: InventoryItem[] }>(
      `/api/v1/plesk/inventory?${params}`
    );
    setTotal(data.total);
    setItems(data.items);
    setSelected(new Set());
  }, [canRead, page, q]);

  useEffect(() => {
    if (!loading && canRead) {
      void load().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    }
  }, [loading, canRead, load]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function bulk(action: string, extra?: Record<string, unknown>) {
    if (!canManage || selected.size === 0) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const data = await apiSend<{
        queuedCount?: number;
        updated?: number;
        note?: string;
        rows?: unknown[];
      }>("POST", "/api/v1/plesk/inventory/bulk", {
        websiteIds: [...selected],
        action,
        ...extra,
      });
      if (action === "export" && data.rows) {
        const blob = new Blob([JSON.stringify(data.rows, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `inventory-export-${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        setMsg(`Exported ${data.rows.length} row(s)`);
      } else if (action === "queue_scans") {
        setMsg(`Queued ${data.queuedCount ?? 0} scan(s). ${data.note ?? ""}`);
      } else {
        setMsg(`Updated ${data.updated ?? selected.size} site(s)`);
      }
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (!loading && !canRead) {
    return (
      <PageShell background="dotted-waves" title="Hosted sites">
        <ErrorAlert title="Not authorized">You do not have permission to view hosted inventory.</ErrorAlert>
      </PageShell>
    );
  }

  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <PageShell
      background="dotted-waves"
      title="Hosted sites"
      description="Sites synced from hosting. Search, select rows, then queue scans or turn on monitoring from the toolbar."
    >
    <div ref={rootRef} className="inventory-page">
      {err && <ErrorAlert>{err}</ErrorAlert>}
      {msg && <p className="muted">{msg}</p>}

      <PageTabs
        aria-label="Hosted inventory sections"
        value={invTab}
        onValueChange={setInvTab}
        tabs={[
          {
            id: "sites",
            label: "Sites",
            badge: total || undefined,
            panel: (
              <>
      <div className="toolbar" style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", marginBottom: "1rem" }}>
        <Input
          type="search"
          placeholder="Search domain, title, subscription…"
          value={q}
          onChange={(e) => {
            setPage(1);
            setQ(e.target.value);
          }}
          aria-label="Search inventory"
        />
        <Button type="button" variant="ghost" onClick={() => void load()} disabled={busy}>
          Refresh
        </Button>
        {canManage && selected.size > 0 ? (
          <Button type="button" variant="primary" onClick={() => setInvTab("actions")}>
            Bulk actions ({selected.size})
          </Button>
        ) : null}
      </div>

      <TableWrap>
        <table className="data-table" style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              {canManage && <th scope="col" />}
              <th scope="col">Domain</th>
              <th scope="col">Server</th>
              <th scope="col">Subscription</th>
              <th scope="col">Status</th>
              <th scope="col">Score</th>
              <th scope="col">Open / new</th>
              <th scope="col">Monitoring</th>
              <th scope="col">Last / next scan</th>
              <th scope="col">Developer</th>
              <th scope="col">Market</th>
            </tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <tr key={row.id}>
                {canManage && (
                  <td>
                    <Checkbox
                      checked={selected.has(row.id)}
                      onChange={() => toggle(row.id)}
                      aria-label={`Select ${row.domain}`}
                    />
                  </td>
                )}
                <td>
                  <div>{row.domain}</div>
                  <div className="muted-sm">
                    {row.title}
                    {row.isAlias ? " · alias" : ""}
                    {row.hasWordpress === true ? " · WP" : row.hasWordpress === false ? " · non-WP" : ""}
                    {row.server?.useMock ? " · mock sync" : ""}
                  </div>
                </td>
                <td>{row.server?.displayName ?? "—"}</td>
                <td>{row.subscription ?? "—"}</td>
                <td>{row.hostingStatus}</td>
                <td>
                  {row.healthScore ?? "—"}
                  {row.severity.critical != null && (
                    <div className="muted-sm">
                      C{row.severity.critical}/S{row.severity.serious}/M{row.severity.moderate}
                    </div>
                  )}
                </td>
                <td className="muted-sm">
                  {row.openFindingCount ?? 0} / {row.lastRegressionCount ?? 0}
                  <div>
                    <Link to={`/remediation?websiteId=${row.id}`}>Findings</Link>
                    {" · "}
                    <Link to="/monitoring">Monitor</Link>
                  </div>
                </td>
                <td>
                  {row.monitoringEnabled ? "On" : "Off"} ({row.scanFrequency})
                </td>
                <td className="muted-sm">
                  {row.lastScanAt ? new Date(row.lastScanAt).toLocaleString() : "—"}
                  <br />
                  {row.nextScanAt ? new Date(row.nextScanAt).toLocaleString() : "—"}
                </td>
                <td>{row.assignedDeveloper?.name || row.assignedDeveloper?.email || "—"}</td>
                <td>{row.market?.name ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      {!items.length ? (
        <EmptyState
          title="No hosted sites yet"
          description="Super Admins can add a Plesk server (mock or live) and run sync to fill this list."
        />
      ) : null}

      <div style={{ display: "flex", gap: "1rem", alignItems: "center", marginTop: "1rem" }}>
        <Button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
          Previous
        </Button>
        <span className="muted-sm">
          Page {page} / {pages} · {total} site(s)
        </span>
        <Button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
          Next
        </Button>
      </div>
              </>
            ),
          },
          {
            id: "actions",
            label: "Actions",
            badge: canManage ? selected.size || undefined : undefined,
            hidden: !canManage,
            panel: (
              <>
                <p className="muted-sm">
                  Select sites on the Sites tab, then run bulk operations here. Selection: {selected.size} site(s).
                </p>
                <div className="toolbar" style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginTop: "0.75rem" }}>
                  <Button type="button" variant="primary" disabled={busy || !selected.size} onClick={() => void bulk("queue_scans")}>
                    Queue scans ({selected.size})
                  </Button>
                  <Button type="button" disabled={busy || !selected.size} onClick={() => void bulk("enable_monitoring")}>
                    Enable monitoring
                  </Button>
                  <Button type="button" disabled={busy || !selected.size} onClick={() => void bulk("disable_monitoring")}>
                    Disable monitoring
                  </Button>
                  <Button
                    type="button"
                    disabled={busy || !selected.size}
                    onClick={() => void bulk("set_frequency", { scanFrequency: "WEEKLY" })}
                  >
                    Frequency → weekly
                  </Button>
                  <Button type="button" disabled={busy || !selected.size} onClick={() => void bulk("export")}>
                    Export JSON
                  </Button>
                </div>
              </>
            ),
          },
        ]}
      />
    </div>
    </PageShell>
  );
}
