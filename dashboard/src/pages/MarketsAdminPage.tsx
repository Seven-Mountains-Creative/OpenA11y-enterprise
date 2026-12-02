import { FormEvent, useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext.js";
import { apiGet, apiSend } from "../lib/api.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";
import { PageShell } from "../components/PageShell.js";
import { ErrorAlert } from "../components/ErrorAlert.js";
import { StaggerList } from "../components/motion/StaggerList.js";
import { Button, Checkbox, Field, Input, PageTabs, Select } from "../components/ui/index.js";

interface MarketRow {
  id: string;
  name: string;
  code: string | null;
  members: { user: { id: string; email: string; name: string | null; role: string } }[];
  _count: { prospects: number; websites: number };
}

interface UserRow {
  id: string;
  email: string;
  name: string | null;
  role: string;
  markets: { id: string; name: string; code: string | null }[];
}

export function MarketsAdminPage() {
  const { can, loading, providers } = useAuth();
  const rootRef = useRef<HTMLDivElement>(null);
  useGsapReveal(rootRef, []);

  const allowed = can("user:manage") || providers?.allowDevOpenAuth;
  const [markets, setMarkets] = useState<MarketRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [selectedUser, setSelectedUser] = useState("");
  const [selectedMarkets, setSelectedMarkets] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [marketsTab, setMarketsTab] = useState("markets");

  async function load() {
    const [m, u] = await Promise.all([
      apiGet<{ markets: MarketRow[] }>("/api/v1/markets"),
      apiGet<{ users: UserRow[] }>("/api/v1/markets/users"),
    ]);
    setMarkets(m.markets);
    setUsers(u.users);
  }

  useEffect(() => {
    if (!loading && allowed) {
      void load().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    }
  }, [loading, allowed]);

  useEffect(() => {
    const u = users.find((x) => x.id === selectedUser);
    setSelectedMarkets(u ? u.markets.map((m) => m.id) : []);
  }, [selectedUser, users]);

  async function createMarket(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await apiSend("POST", "/api/v1/markets", { name, code: code || null });
      setName("");
      setCode("");
      setMsg("Market created");
      await load();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    }
  }

  async function assign(e: FormEvent) {
    e.preventDefault();
    if (!selectedUser) return;
    setErr(null);
    try {
      await apiSend("PUT", "/api/v1/markets/assign", {
        userId: selectedUser,
        marketIds: selectedMarkets,
      });
      setMsg("Market assignment saved (sales ACL uses these memberships)");
      await load();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    }
  }

  if (!loading && !allowed) {
    return (
      <PageShell background="grain-mass" title="Markets & team">
        <p className="muted">Super Admin permission required for market / team assignment.</p>
      </PageShell>
    );
  }

  return (
    <PageShell
      background="grain-mass"
      title="Markets & team"
      description="Create markets and assign them to people so sales access stays scoped correctly."
    >
    <div ref={rootRef}>
      {err && <ErrorAlert>{err}</ErrorAlert>}
      {msg && <p className="muted">{msg}</p>}

      <PageTabs
        aria-label="Markets and team sections"
        value={marketsTab}
        onValueChange={setMarketsTab}
        tabs={[
          {
            id: "markets",
            label: "Markets",
            badge: markets.length || undefined,
            panel: (
              <>
                <form onSubmit={(e) => void createMarket(e)} className="stack" style={{ maxWidth: "24rem" }}>
                  <h2 className="section-panel__title">New market</h2>
                  <Field label="Name" htmlFor="market-name">
                    <Input id="market-name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} required />
                  </Field>
                  <Field label="Code (optional)" htmlFor="market-code">
                    <Input id="market-code" placeholder="Code" value={code} onChange={(e) => setCode(e.target.value)} />
                  </Field>
                  <Button type="submit" variant="primary">
                    Create market
                  </Button>
                </form>
                <section style={{ marginTop: "1.5rem" }}>
                  <h2 className="section-panel__title">Existing markets</h2>
                  <ul>
                    {markets.map((m) => (
                      <li key={m.id}>
                        <strong>{m.name}</strong>
                        {m.code ? ` (${m.code})` : ""} — {m.members.length} member(s), {m._count.prospects}{" "}
                        prospect(s)
                      </li>
                    ))}
                    {!markets.length && <li className="muted">No markets yet.</li>}
                  </ul>
                </section>
              </>
            ),
          },
          {
            id: "assign",
            label: "Assign",
            panel: (
              <form onSubmit={(e) => void assign(e)} className="stack" style={{ maxWidth: "28rem" }}>
                <h2 className="section-panel__title">Assign markets to user</h2>
                <Field label="User" htmlFor="market-user">
                  <Select
                    id="market-user"
                    value={selectedUser}
                    onChange={(e) => setSelectedUser(e.target.value)}
                    required
                  >
                    <option value="">Select…</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.email} ({u.role})
                      </option>
                    ))}
                  </Select>
                </Field>
                <fieldset>
                  <legend>Markets</legend>
                  {markets.map((m) => (
                    <Checkbox
                      key={m.id}
                      checked={selectedMarkets.includes(m.id)}
                      onChange={(e) => {
                        setSelectedMarkets((prev) =>
                          e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)
                        );
                      }}
                      label={m.name}
                    />
                  ))}
                </fieldset>
                <Button type="submit" variant="primary" disabled={!selectedUser}>
                  Save assignment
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
