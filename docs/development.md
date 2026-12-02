# Development guide (Phase 2 foundation)

## Workspaces

| Path | Package | Role |
|------|---------|------|
| `shared/` | `@global-wcag/shared` | Types, WCAG registry, roles, scoring |
| `scanner/` | `@global-wcag/scanner` | Crawl/scan engine library + optional legacy HTTP |
| `database/` | `@global-wcag/database` | Prisma schema, client, migrations, seed |
| `api/` | `@global-wcag/api` | Auth, RBAC, job enqueue, SSE progress |
| `worker/` | `@global-wcag/worker` | BullMQ consumer → `runScan` |
| `dashboard/` | `@global-wcag/dashboard` | Vite UI (job queue + legacy fallback) |

## Local enterprise stack

1. Copy env: `cp .env.example .env` (or copy on Windows).
2. Start data plane: `npm run docker:up` (Postgres + dedicated Redis). Requires Docker Desktop running.
3. Migrate + seed:

```bash
npm install
npm run db:migrate
npm run db:seed
```

4. Run API + worker + UI:

```bash
npm run setup          # Playwright Chromium once
npm run dev:enterprise
```

- API: http://localhost:8787  
- Dashboard: http://localhost:5173 (proxies `/api` → API)  
- With `ALLOW_DEV_OPEN_AUTH=1`, scans work without login (dev only).

### Auth flows

- **CSRF:** `GET /api/v1/auth/csrf` → send `X-CSRF-Token` on cookie-authenticated mutations (Bearer skips CSRF).
- **Login:** `POST /api/v1/auth/login` `{ email, password }` → persistent httpOnly `oa_session` cookie (`SESSION_TTL_DAYS`, default 30) (+ optional `sessionToken` for Bearer clients). Refresh/tab-close keep you signed in; see [authentication.md](authentication.md).
- **Invite (no public signup):** `POST /api/v1/auth/invitations` (needs `user:invite`). Production **does not** return raw tokens; use `POST /api/v1/auth/invitations/:id/regenerate-token` for one-time admin reveal. Dev may set `ALLOW_INVITE_TOKEN_IN_RESPONSE=1`.
- **Accept:** `POST /api/v1/auth/accept-invitation` `{ token, password, name? }`.
- **SSO (live):** `GET /api/v1/auth/oauth/google/start` or `.../microsoft/start` (requires OAuth app env vars). Invitation-only: account or pending invite required.
- **SSO (DEV MOCK):** `SSO_DEV_MOCK=1` then `POST /api/v1/auth/oauth/:provider/dev-mock` `{ email }` — clearly labeled; disabled in production.

### Queued scan

```http
POST /api/v1/scans
{ "url": "https://example.com", "crawlSite": true, "maxPages": 20 }

GET /api/v1/scans/:jobId          # poll
GET /api/v1/scans/:jobId/events   # SSE
GET /api/v1/scans/:jobId/report   # ScanReport JSON when COMPLETED
```

Worker persists `ReportArtifact.reportJson` (full engine `ScanReport`) and score, then generates **executive + technical PDFs** (Playwright HTML→PDF), stores under `REPORT_STORAGE_DIR`, and emails the requester when SMTP is configured (otherwise console adapter).

Download (authorized):

- `GET /api/v1/scans/:id/reports/executive.pdf`
- `GET /api/v1/scans/:id/reports/technical.pdf`

### Sales portal

See [sales-user-guide.md](sales-user-guide.md). API: `/api/v1/sales/*`. UI: `/sales`.

## Legacy OSS mode (no Postgres/Redis)

```bash
npm run dev
```

Runs scanner sync HTTP + dashboard. SSRF + production fail-closed still apply to the legacy server. Set `VITE_USE_JOB_QUEUE=0` if you only run the legacy scanner.

## Tests

```bash
npm test                 # scanner SSRF + reporting sanitize + plesk mock/crypto (node:test)
npm run build            # all workspaces (includes plesk)
```

Plesk mock demo: after migrate, open **Plesk servers** → create with “Use MOCK adapter” → Sync → **Hosted sites**. See [plesk-integration.md](plesk-integration.md).

Integration/e2e against Postgres/Redis: run after `docker:up` (blocked if Docker daemon is down).

## Security notes for contributors

- Never put `DATABASE_URL`, Plesk, or session secrets in `VITE_*` vars.
- Production requires `DATABASE_URL`, `REDIS_URL`, `SESSION_SECRET` (≥32 chars), and `CREDENTIALS_ENCRYPTION_KEY` (≥32 chars) for Plesk credential blobs.
- Plesk sync job payloads must never include credentials — only `pleskServerId` / `syncRunId`.
- `ALLOW_DEV_OPEN_AUTH` is ignored/unsafe — must stay unset in production (`loadApiConfig` only enables it when not production).
