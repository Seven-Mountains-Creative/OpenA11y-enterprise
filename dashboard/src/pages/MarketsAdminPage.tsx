import { FormEvent, useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext.js";
import { apiGet, apiSend } from "../lib/api.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";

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
    return <p className="muted">Super Admin permission required for market / team assignment.</p>;
  }

  return (
    <div ref={rootRef} className="page">
      <header className="page-header">
        <h1>Markets & team</h1>
        <p className="lede">Assign markets to users for sales ACL scoping.</p>
      </header>

      <form onSubmit={(e) => void createMarket(e)} style={{ display: "grid", gap: "0.5rem", maxWidth: "24rem" }}>
        <h2>New market</h2>
        <input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} required />
        <input placeholder="Code (optional)" value={code} onChange={(e) => setCode(e.target.value)} />
        <button type="submit">Create market</button>
      </form>

      <section style={{ marginTop: "2rem" }}>
        <h2>Existing markets</h2>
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

      <form onSubmit={(e) => void assign(e)} style={{ marginTop: "2rem", display: "grid", gap: "0.75rem", maxWidth: "28rem" }}>
        <h2>Assign markets to user</h2>
        <label>
          User
          <select value={selectedUser} onChange={(e) => setSelectedUser(e.target.value)} required>
            <option value="">Select…</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.email} ({u.role})
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>Markets</legend>
          {markets.map((m) => (
            <label key={m.id} style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
              <input
                type="checkbox"
                checked={selectedMarkets.includes(m.id)}
                onChange={(e) => {
                  setSelectedMarkets((prev) =>
                    e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)
                  );
                }}
              />
              {m.name}
            </label>
          ))}
        </fieldset>
        <button type="submit" disabled={!selectedUser}>
          Save assignment
        </button>
      </form>

      {err && <p className="error">{err}</p>}
      {msg && <p className="muted">{msg}</p>}
    </div>
  );
}
