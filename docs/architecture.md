# Architecture overview

**Audience:** engineers extending OpenA11y toward the Seven Mountains enterprise platform.  
**Honesty rule:** **Current** = implemented in tree; **Target (later phases)** = not built yet.

---

## Current architecture (Phase 6 inventory — v0.4)

```mermaid
flowchart TB
  subgraph ui [Dashboard Vite]
    Pages[Home Sales Inventory Plesk Admin]
    Client[lib/scanner.ts job queue + legacy fallback]
  end
  subgraph apiPkg [api workspace]
    Auth[Invitation sessions RBAC]
    Scans[POST /api/v1/scans]
    PleskAPI[Plesk servers + inventory]
    SSE[GET /scans/:id/events]
    SSRF1[validateScanTargetUrl]
    Q[BullMQ scan + plesk-sync producers]
  end
  subgraph workerPkg [worker workspace]
    W[Scan consumer]
    PS[plesk-sync consumer]
    Engine[scanner runScan]
    Persist[ReportArtifact]
    SyncInv[runPleskServerSync]
  end
  subgraph pleskPkg [plesk workspace]
    Mock[MockPleskClient]
    Rest[RestPleskClient read-only]
    Cred[encryptSecret AES-GCM]
  end
  subgraph data [Data plane]
    PG[(PostgreSQL Prisma)]
    Redis[(Redis dedicated)]
  end
  Pages --> Client
  Client -->|enqueue / SSE / poll| Auth
  Auth --> Scans
  Auth --> PleskAPI
  Scans --> SSRF1
  Scans --> Q
  PleskAPI --> Q
  PleskAPI --> Cred
  Q --> Redis
  Redis --> W
  Redis --> PS
  W --> Engine
  W --> Persist
  PS --> SyncInv
  SyncInv --> Mock
  SyncInv --> Rest
  Persist --> PG
  SyncInv --> PG
  Scans --> PG
  Auth --> PG
```

### Process model

| Mode | Command | Processes |
|------|---------|-----------|
| Enterprise | `npm run dev:enterprise` | `api` + `worker` + `dashboard` (+ Postgres/Redis) |
| Legacy OSS | `npm run dev` | `scanner` HTTP sync + `dashboard` |

### Packages

| Path | Responsibility |
|------|----------------|
| `shared/` | WCAG registry, `ScanReport` types, `roles`, `scoring` |
| `scanner/` | **Library** `runScan` + checks + `ssrf.ts`; optional legacy HTTP |
| `database/` | Prisma models + migrations |
| `api/` | Sessions, invitations, RBAC, CSRF, OIDC, enqueue, SSE, PDF download |
| `worker/` | Queue consumer → `runScan` → PDF/email delivery |
| `reporting/` | Sanitized HTML templates, Playwright PDF, storage, SMTP |
| `plesk/` | Read-only REST + mock clients, credential crypto, inventory sync |
| `dashboard/` | UI; Vite proxies `/api` → API |

### HTTP API (enterprise `api`)

| Method | Path | Notes |
|--------|------|-------|
| `GET` | `/health` | Liveness |
| `POST` | `/api/v1/auth/login` | Local password |
| `POST` | `/api/v1/auth/invitations` | Invite-only provisioning |
| `POST` | `/api/v1/auth/accept-invitation` | Set password + session |
| `GET` | `/api/v1/auth/providers` | Local + SSO stub status |
| `POST` | `/api/v1/scans` | SSRF check → persist `ScanJob` → BullMQ |
| `GET` | `/api/v1/scans/:id` | Status / progress |
| `GET` | `/api/v1/scans/:id/events` | SSE |
| `GET` | `/api/v1/scans/:id/report` | Stored `ScanReport` JSON |
| `*` | `/api/v1/sales/*` | Prospects / opportunities (ACL) |
| `*` | `/api/v1/plesk/*` | Servers, sync, inventory (see [plesk-integration.md](plesk-integration.md)) |
| `*` | `/api/v1/markets/*` | Market admin + user assignment |

Legacy sync routes remain on the **scanner** process (`/api/v1/scan`, `/stream`) with SSRF.

### AuthZ (current)

Roles: `SUPER_ADMIN`, `DEVELOPMENT_TEAM`, `SALES_MANAGER`, `SALES_REPRESENTATIVE`, `READ_ONLY_VIEWER` — permissions in `shared/src/roles.ts`, enforced in `api` middleware.  
SSO: interfaces only (`api/src/auth/sso-providers.ts`).  
Dev: `ALLOW_DEV_OPEN_AUTH=1` (non-production only).

### Security (current)

| Control | Status |
|---------|--------|
| SSRF (DNS + private/metadata denylist + redirect probe) | **Done** (`scanner/src/ssrf.ts`) |
| Production fail-closed secrets | **Done** (api + legacy scanner) |
| Server-side sessions (httpOnly cookie) | **Done** |
| Secrets out of Vite bundle | **Done** for DB/Redis/session (legacy `VITE_SCANNER_KEY` optional only) |
| Google/Microsoft SSO | **Live OIDC when configured**; `SSO_DEV_MOCK` for local |
| CSRF (cookie mutations) | **Done** (double-submit) |
| PDF + email delivery | **Done** (local storage; S3 stub) |
| Sales portal | **Done** (prospect/opportunity ACL) |
| Plesk read-only inventory | **Done** (mock + REST; verify live version before prod) |
| Scheduled monitoring / remediation workspace | **Done** (Phase 7; richer ComparePage polish remaining) |

### Crawl + scan pipeline (unchanged engine — preserve)

1. Discover URLs — `url-discovery.ts`
2. Navigate — Playwright (+ optional Plesk interstitial bypass)
3. Viewports + axe + registered checks + reflow
4. Dedupe + criterion merge → `ScanReport`

### Extension philosophy (preserve)

- Plugins: `scanner/src/checks/plugins/*.check.ts` + `npm run sync-plugins`
- See [extending-checks.md](extending-checks.md)

---

## Target architecture (Phases 3–8 — not fully built)

- Real Google Workspace + Microsoft Entra ID OIDC  
- Sales presets / opportunities  
- Playwright HTML→PDF + email  
- Plesk read-only multi-server inventory (separate from `plesk-bypass.ts`)  
- Monitoring schedules + remediation workspace  
- Hardened CI, rate limits, audit logs, admin health (**Phase 8 Done**; Docker e2e still Blocked)  

See [`../IMPLEMENTATION_PLAN.md`](../IMPLEMENTATION_PLAN.md).

## Related docs

- [Development](development.md) · [Implementation checklist](implementation-checklist.md) · [Setup](setup.md) · [Methodology](methodology.md)
