import { useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { ROLE_LABELS } from "@global-wcag/shared";
import { useAuth } from "../context/AuthContext.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";
import { PageShell } from "../components/PageShell.js";
import { ErrorAlert } from "../components/ErrorAlert.js";
import { Button, Field, Input } from "../components/ui/index.js";
import { defaultAuthenticatedPath } from "../lib/nav-access.js";

export function LoginPage() {
  const { user, loading, login, providers, ssoStartUrl, devMockSso, can } = useAuth();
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
    return (
      <Navigate
        to={defaultAuthenticatedPath({
          can,
          allowDevOpenAuth: providers?.allowDevOpenAuth,
          hasRealUser: true,
        })}
        replace
      />
    );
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
    <PageShell background="dark-veil" hideHeader>
      <div ref={rootRef} className="auth-panel">
        <h1>Sign in</h1>
        <p className="muted">
          Invitation-only. After sign-in, sales users go straight to <strong>Scan a website</strong>. Automated checks
          help plan fixes — they do not prove legal conformance.
        </p>
        {(err || ssoError) && <ErrorAlert>{err || ssoError}</ErrorAlert>}

        <form className="card stack" onSubmit={onSubmit}>
          <Field label="Email" htmlFor="login-email">
            <Input
              id="login-email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field label="Password" htmlFor="login-password">
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Signing in…" : "Sign in with password"}
          </Button>
        </form>

        <div className="card stack">
          <h2 className="section-panel__title" style={{ marginTop: 0 }}>
            Single sign-on
          </h2>
          {providers?.sso.google?.mode === "live" ? (
            <a className="btn-primary" href={ssoStartUrl("google")}>
              Continue with Google Workspace
            </a>
          ) : (
            <p className="muted-sm">Google sign-in is not available on this environment.</p>
          )}
          {providers?.sso.microsoft?.mode === "live" ? (
            <a className="btn-primary" href={ssoStartUrl("microsoft")}>
              Continue with Microsoft
            </a>
          ) : (
            <p className="muted-sm">Microsoft sign-in is not available on this environment.</p>
          )}

          {providers?.ssoDevMock ? (
            <div className="dev-mock-box stack">
              <strong>DEV MOCK SSO</strong>
              <p className="muted-sm" style={{ margin: 0 }}>
                Non-production only. Requires an existing user or pending invitation for the email.
              </p>
              <Field label="Mock email" htmlFor="mock-email">
                <Input
                  id="mock-email"
                  value={mockEmail}
                  onChange={(e) => setMockEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </Field>
              <div className="row">
                <Button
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
                </Button>
                <Button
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
                </Button>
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
    </PageShell>
  );
}
