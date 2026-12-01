import { FormEvent, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { apiSend } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";

export function AcceptInvitePage() {
  const { user, refresh } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const initialToken = useMemo(() => params.get("token") ?? "", [params]);
  const [token, setToken] = useState(initialToken);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useGsapReveal(rootRef, []);

  if (user) {
    return <Navigate to="/" replace />;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 12) {
      setErr("Password must be at least 12 characters");
      return;
    }
    if (password !== confirm) {
      setErr("Passwords do not match");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await apiSend("POST", "/api/v1/auth/accept-invitation", {
        token: token.trim(),
        password,
        name: name.trim() || undefined,
      });
      await refresh();
      navigate("/", { replace: true });
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={rootRef} className="auth-panel">
      <h1>Accept invitation</h1>
      <p className="muted">Set a password for your invitation-only account. You can link Google/Microsoft SSO after signing in.</p>
      {err && <p className="err-text">{err}</p>}
      <form className="card stack" onSubmit={onSubmit}>
        <label>
          Invitation token
          <input required value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />
        </label>
        <label>
          Display name (optional)
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Password (min 12)
          <input
            type="password"
            required
            minLength={12}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
        </label>
        <label>
          Confirm password
          <input
            type="password"
            required
            minLength={12}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password"
          />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? "Creating account…" : "Create account"}
        </button>
      </form>
      <p className="muted-sm">
        <Link to="/login">Back to sign in</Link>
      </p>
    </div>
  );
}
