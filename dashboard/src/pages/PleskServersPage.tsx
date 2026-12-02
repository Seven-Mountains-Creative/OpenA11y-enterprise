import { FormEvent, useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext.js";
import { apiGet, apiSend } from "../lib/api.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";
import { PageShell } from "../components/PageShell.js";
import { ErrorAlert } from "../components/ErrorAlert.js";
import { StaggerList } from "../components/motion/StaggerList.js";
import { Button, Checkbox, Field, Input, PageTabs } from "../components/ui/index.js";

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
  const [pleskTab, setPleskTab] = useState("servers");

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
    return (
      <PageShell background="orbit-rings" title="Servers">
        <p className="muted">Super Admin permission required to manage Plesk servers.</p>
      </PageShell>
    );
  }

  return (
    <PageShell
      background="orbit-rings"
      title="Servers"
      description="Connect hosting servers so hosted sites can sync into inventory. Credentials stay encrypted on the server and never reach the browser."
    >
    <div ref={rootRef}>
      {err && <ErrorAlert>{err}</ErrorAlert>}
      {msg && <p className="muted">{msg}</p>}

      <PageTabs
        aria-label="Plesk server sections"
        value={pleskTab}
        onValueChange={setPleskTab}
        tabs={[
          {
            id: "servers",
            label: "Servers",
            badge: servers.length || undefined,
            panel: (
              <ul className="admin-entity-list">
                {servers.map((s) => (
                  <li key={s.id} className="admin-entity-list__item">
                    <strong>{s.displayName}</strong>
                    <div className="muted-sm admin-entity-list__meta">
                      {s.hostname} · {s.apiEndpoint}
                      <br />
                      Status: {s.connectionLabel}
                      {s.apiVersionHint ? ` · ${s.apiVersionHint}` : ""}
                      <br />
                      {s.lastHealthMessage}
                      {s.lastSyncAt ? ` · Last sync ${new Date(s.lastSyncAt).toLocaleString()}` : ""}
                    </div>
                    <div className="admin-entity-list__actions">
                      <Button type="button" disabled={busy} onClick={() => void test(s.id)}>
                        Test connection
                      </Button>
                      <Button type="button" disabled={busy} onClick={() => void sync(s.id)}>
                        Sync inventory
                      </Button>
                    </div>
                  </li>
                ))}
                {!servers.length && <li className="muted">No servers configured yet.</li>}
              </ul>
            ),
          },
          {
            id: "add",
            label: "Add server",
            panel: (
              <form onSubmit={(e) => void onCreate(e)} className="stack" style={{ maxWidth: "36rem" }}>
                <h2 className="section-panel__title">Add server</h2>
                <Field label="Display name" htmlFor="plesk-display-name">
                  <Input
                    id="plesk-display-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                  />
                </Field>
                <Field label="Hostname" htmlFor="plesk-hostname">
                  <Input id="plesk-hostname" value={hostname} onChange={(e) => setHostname(e.target.value)} required />
                </Field>
                <Field label="API endpoint" htmlFor="plesk-endpoint">
                  <Input
                    id="plesk-endpoint"
                    value={apiEndpoint}
                    onChange={(e) => setApiEndpoint(e.target.value)}
                    required
                  />
                </Field>
                <Checkbox
                  checked={useMock}
                  onChange={(e) => setUseMock(e.target.checked)}
                  label="Use MOCK adapter (dev/test — not production)"
                />
                {!useMock ? (
                  <Field label="API key (stored encrypted; never shown again)" htmlFor="plesk-api-key">
                    <Input
                      id="plesk-api-key"
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      autoComplete="off"
                      required
                    />
                  </Field>
                ) : null}
                <Button type="submit" variant="primary" disabled={busy}>
                  Save server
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
