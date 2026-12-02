# Authentication

## Models

- **Invitation-only** local password accounts (`Invitation` → accept → `User` + `Session`)
- Optional **Google / Microsoft OIDC** when client IDs/secrets configured
- `SSO_DEV_MOCK` labeled mock IdP (**non-production only**)
- `ALLOW_DEV_OPEN_AUTH` synthetic Dev Team user (**non-production only**)

## Session (stay signed in)

- Opaque token hashed at rest in Postgres `Session`; cookie name `oa_session` (`SESSION_COOKIE_NAME`)
- **Persistent cookie** with `Max-Age` / `Expires` from `SESSION_TTL_DAYS` (default **30**, clamped 1–90) — not a browser session-only cookie
- Survives refreshes, tab closes, and API process restarts (DB-backed). Redis is for job queues, not auth.
- **Sliding renewal:** when less than half the TTL remains, the API extends the DB row and re-sets the cookie on authenticated requests
- `httpOnly` + `SameSite=Lax`; `Secure` when `COOKIE_SECURE=1` or `NODE_ENV=production`
- CSRF: `GET /api/v1/auth/csrf` → double-submit `oa_csrf` + `X-CSRF-Token` on cookie mutations (aligned to the same TTL)
- Dashboard: `/api/v1/auth/me` on load; **does not clear** the in-memory user on transient network/5xx errors — only on definitive `401` or logout
- Prefer empty `VITE_SCANNER_URL` (Vite `/api` proxy) so cookies stay same-origin in local dev

Configure: `SESSION_TTL_DAYS=30` in `.env` (see `.env.example`). No “keep me signed in” checkbox — this internal app stays signed in by default.

## Roles

See `shared/src/roles.ts`: Super Admin, Development Team, Sales Manager, Sales Representative, Read-Only Viewer.

Sensitive actions are audited (`auth.login`, `auth.invite`, etc.).
