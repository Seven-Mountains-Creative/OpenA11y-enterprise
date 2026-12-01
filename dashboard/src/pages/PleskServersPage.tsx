import { FormEvent, useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext.js";
import { apiGet, apiSend } from "../lib/api.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";

interface PleskServerRow {
  id: string;
  displayName: string;
  hostname: string;
  apiEndpoint: string;
  authMethod: string;
  hasCredentials: boolean;
  useMock: boolean;
  tlsVerify: boolean;
  connectionStatus: string;
  connectionLabel: string;
  lastHealthMessage: string | null;
  apiVersionHint: string | null;
  syncSchedule: string | null;
  tags: string[];
  lastSyncAt: string | null;
}

export function PleskServersPage() {
  const { can, loading, providers } = useAuth();
  const rootRef = useRef<HTMLDivElement>(null);
  useGsapReveal(rootRef, []);

  const allowed = can("plesk:server:manage") || providers?.allowDevOpenAuth;
  const [servers, setServers] = useState<PleskServerRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [displayName, setDisplayName] = useState("Local mock Plesk");
  const [hostname, setHostname] = useState("mock.plesk.local");
  const [apiEndpoint, setApiEndpoint] = useState("https://mock.plesk.local:8443");
  const [useMock, setUseMock] = useState(true);
  const [apiKey, setApiKey] = useState("");

  async function load() {
    const data = await apiGet<{ servers: PleskServerRow[] }>("/api/v1/plesk/servers");
    setServers(data.servers);
  }

  useEffect(() => {
    if (!loading && allowed) {
      void load().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    }
  }, [loading, allowed]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await apiSend("POST", "/api/v1/plesk/servers", {
        displayName,
        hostname,
        apiEndpoint,
        authMethod: "API_KEY",
        useMock,
        tlsVerify: true,
        credentials: useMock ? undefined : { apiKey },
        tags: useMock ? ["mock", "dev"] : [],
      });
      setMsg(useMock ? "Mock server created (not a live connection)." : "Server saved.");
      await load();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  async function test(id: string) {
    setBusy(true);
    setErr(null);
    try {
      const data = await apiSend<{ health: { mode: string; message: string } }>(
        "POST",
        `/api/v1/plesk/servers/${id}/test`,
        {}
      );
      setMsg(`Health (${data.health.mode}): ${data.health.message}`);
      await load();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  async function sync(id: string) {
    setBusy(true);
    setErr(null);
    try {
      const data = await apiSend<{ syncRunId: string }>("POST", `/api/v1/plesk/servers/${id}/sync`, {});
      setMsg(`Sync queued: ${data.syncRunId}`);
      await load();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  if (!loading && !allowed) {
    return <p className="muted">Super Admin permission required to manage Plesk servers.</p>;
  }

  return (
    <div ref={rootRef} className="page">
      <header className="page-header">
        <h1>Plesk servers</h1>
        <p className="lede">
          Read-only multi-server configuration. Credentials stay encrypted server-side and never
          reach the browser or crawl workers.
        </p>
      </header>

      <form onSubmit={(e) => void onCreate(e)} className="card-form" style={{ maxWidth: "36rem", marginBottom: "2rem" }}>
        <h2>Add server</h2>
        <label>
          Display name
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
        </label>
        <label>
          Hostname
          <input value={hostname} onChange={(e) => setHostname(e.target.value)} required />
        </label>
        <label>
          API endpoint
          <input value={apiEndpoint} onChange={(e) => setApiEndpoint(e.target.value)} required />
        </label>
        <label style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          <input type="checkbox" checked={useMock} onChange={(e) => setUseMock(e.target.checked)} />
          Use MOCK adapter (dev/test — not production)
        </label>
        {!useMock && (
          <label>
            API key (stored encrypted; never shown again)
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              autoComplete="off"
              required
            />
          </label>
        )}
        <button type="submit" disabled={busy}>
          Save server
        </button>
      </form>

      {err && <p className="error">{err}</p>}
      {msg && <p className="muted">{msg}</p>}

      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: "1rem" }}>
        {servers.map((s) => (
          <li key={s.id} style={{ borderTop: "1px solid var(--border, #333)", paddingTop: "1rem" }}>
            <strong>{s.displayName}</strong>
            <div className="muted-sm">
              {s.hostname} · {s.apiEndpoint}
              <br />
              Status: {s.connectionLabel}
              {s.apiVersionHint ? ` · ${s.apiVersionHint}` : ""}
              <br />
              {s.lastHealthMessage}
              {s.lastSyncAt ? ` · Last sync ${new Date(s.lastSyncAt).toLocaleString()}` : ""}
            </div>
            <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
              <button type="button" disabled={busy} onClick={() => void test(s.id)}>
                Test connection
              </button>
              <button type="button" disabled={busy} onClick={() => void sync(s.id)}>
                Sync inventory
              </button>
            </div>
          </li>
        ))}
        {!servers.length && <li className="muted">No servers configured yet.</li>}
      </ul>
    </div>
  );
}
