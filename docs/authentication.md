# Authentication

## Models

- **Invitation-only** local password accounts (`Invitation` → accept → `User` + `Session`)
- Optional **Google / Microsoft OIDC** when client IDs/secrets configured
- `SSO_DEV_MOCK` labeled mock IdP (**non-production only**)
- `ALLOW_DEV_OPEN_AUTH` synthetic Dev Team user (**non-production only**)

## Session

- Opaque token hashed at rest; cookie name `oa_session` (configurable)
- `COOKIE_SECURE=1` / production enables Secure flag
- CSRF: `GET /api/v1/auth/csrf` → `X-CSRF-Token` on cookie mutations

## Roles

See `shared/src/roles.ts`: Super Admin, Development Team, Sales Manager, Sales Representative, Read-Only Viewer.

Sensitive actions are audited (`auth.login`, `auth.invite`, etc.).
