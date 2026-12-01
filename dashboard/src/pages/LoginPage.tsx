import { useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { ROLE_LABELS } from "@global-wcag/shared";
import { useAuth } from "../context/AuthContext.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";

export function LoginPage() {
  const { user, loading, login, providers, ssoStartUrl, devMockSso } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mockEmail, setMockEmail] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [params] = useSearchParams();
  const rootRef = useRef<HTMLDivElement>(null);
  useGsapReveal(rootRef, []);

  const ssoError = params.get("error") || (params.get("sso_error") ? "SSO failed" : null);

  if (!loading && user) {
    return <Navigate to="/" replace />;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await login(email.trim(), password);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={rootRef} className="auth-panel">
      <h1>Sign in</h1>
      <p className="muted">
        Invitation-only access. Automated scans assist WCAG evaluation — they do not prove legal conformance.
      </p>
      {(err || ssoError) && <p className="err-text">{err || ssoError}</p>}

      <form className="card stack" onSubmit={onSubmit}>
        <label>
          Email
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in with password"}
        </button>
      </form>

      <div className="card stack">
        <h3>Single sign-on</h3>
        {providers?.sso.google?.mode === "live" ? (
          <a className="btn-primary" href={ssoStartUrl("google")}>
            Continue with Google Workspace
          </a>
        ) : (
          <p className="muted-sm">Google SSO not configured (set GOOGLE_* env).</p>
        )}
        {providers?.sso.microsoft?.mode === "live" ? (
          <a className="btn-primary" href={ssoStartUrl("microsoft")}>
            Continue with Microsoft Entra ID
          </a>
        ) : (
          <p className="muted-sm">Microsoft SSO not configured (set MICROSOFT_* env).</p>
        )}

        {providers?.ssoDevMock ? (
          <div className="dev-mock-box stack">
            <strong>DEV MOCK SSO</strong>
            <p className="muted-sm" style={{ margin: 0 }}>
              Non-production only. Requires an existing user or pending invitation for the email.
            </p>
            <label>
              Mock email
              <input value={mockEmail} onChange={(e) => setMockEmail(e.target.value)} placeholder="you@example.com" />
            </label>
            <div className="row">
              <button
                type="button"
                disabled={!mockEmail.includes("@") || busy}
                onClick={() => {
                  setBusy(true);
                  void devMockSso("google", mockEmail)
                    .catch((ex) => setErr(ex instanceof Error ? ex.message : String(ex)))
                    .finally(() => setBusy(false));
                }}
              >
                Mock Google
              </button>
              <button
                type="button"
                disabled={!mockEmail.includes("@") || busy}
                onClick={() => {
                  setBusy(true);
                  void devMockSso("microsoft", mockEmail)
                    .catch((ex) => setErr(ex instanceof Error ? ex.message : String(ex)))
                    .finally(() => setBusy(false));
                }}
              >
                Mock Microsoft
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <p className="muted-sm">
        Have an invite token? <Link to="/accept-invite">Accept invitation</Link>
      </p>
      {providers?.allowDevOpenAuth ? (
        <p className="muted-sm">
          Dev open auth is enabled on the API — some routes work without login (never in production).
        </p>
      ) : null}
      <p className="muted-sm">Roles: {Object.values(ROLE_LABELS).join(" · ")}</p>
    </div>
  );
}
