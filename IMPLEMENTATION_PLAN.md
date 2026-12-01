# OpenA11y Crawler — Enterprise Transformation Implementation Plan

**Organization:** Seven Mountains Creative / Seven Mountains Media  
**Product:** OpenA11y Crawler → accessibility intelligence platform  
**Phase 1 status:** Assessment complete (2026-12-01)  
**Phase 2 status:** Foundation **implemented**; Docker smoke still **Blocked** when Docker Desktop engine is down (client present, daemon not reachable).  
**Phase 3 status:** API auth + **dashboard sign-in / invite / session nav** implemented; live SSO still needs IdP apps.  
**Sales portal:** Prospect/Opportunity models + `/api/v1/sales/*` + Sales UI workflow **implemented** (Docker e2e still Blocked).  
**Reporting:** PDF+email delivery implemented; S3 stub remains.  
**Phase 6 (partial):** Read-only Plesk package + multi-server admin + `plesk-sync` + inventory UI + markets admin **implemented**.  
**Phase 7:** Recurring monitoring + remediation workflow **implemented**.  
**Phase 8:** Production hardening **implemented** (rate limits, audit, admin health, compose/docs/CI); Docker e2e still **Blocked**; npm audit residual documented.  
**Build / tests / lint:** re-verify after Phase 8  

This plan maps Phases 1–8 onto the **existing** npm-workspaces monorepo. It does not invent APIs, WCAG coverage, or packages that are not present today.

---

## 1. Repository audit summary (verified)

### 1.1 Actual stack (lockfile-resolved)

| Layer | Package / tech | Resolved (from `package-lock.json`) | Notes |
|-------|----------------|-------------------------------------|--------|
| Monorepo | npm workspaces | root `0.1.0` | `shared`, `scanner`, `dashboard` |
| Runtime | Node | engines `>=20`; local Node **24.22.1** | Target LTS **20 or 22** for production |
| Shared | `@global-wcag/shared` | TypeScript only | WCAG registry + `ScanReport` types |
| Scanner | Express **4.22.1** | `scanner/src/server.ts` | Sync HTTP + NDJSON stream |
| Browser | Playwright **1.59.1** | Chromium via `npm run setup` | Headless per request |
| A11y engine | `@axe-core/playwright` **4.11.2** | + 12 builtin heuristics | Custom plugin registry |
| Dashboard | React **18.3.1**, Vite **6.4.2** | Framer Motion **12.40.0**, GSAP **3.15.0** | Aceternity-inspired effects |
| Client PDF | jsPDF **2.5.2** | `dashboard/src/lib/exports.ts` | Developer summary only |
| Auth | Optional shared API key | `SCANNER_API_KEY` / `X-GWCAG-Key` | No users, SSO, or roles |
| DB / queue | **None** | — | No Prisma, Postgres, Redis, BullMQ |
| Validation | Ad-hoc TypeScript | — | **No Zod** |
| Docker | **None** | — | No Dockerfile / compose |
| Tests | **None** | — | CI runs `npm ci` + `npm run build` only |

### 1.2 Current architecture (as implemented)

```
Browser (Vite :5173)
  → POST /api/v1/scan|/stream  (Express :8787)
    → chromium.launch() per request
      → url-discovery (sitemap/robots, same-origin)
      → axe + builtin/plugin checks + reflow
      → ScanReport JSON (in-memory; no persistence)
```

**Concrete modules:**

| Concern | Path |
|---------|------|
| HTTP API | `scanner/src/server.ts` |
| Request option mapping | `scanner/src/scan-request.ts` |
| Crawl + scan orchestration | `scanner/src/scan-runner.ts` (~1k LOC) |
| Sitemap / sampling | `scanner/src/url-discovery.ts` |
| Plesk staging interstitial | `scanner/src/plesk-bypass.ts` |
| Check registry | `scanner/src/checks/registry.ts`, `builtin/`, `plugins/` |
| WCAG criterion registry | `shared/src/wcag22-raw.json` (87 rows), `wcag-registry.ts`, `wcag-ux-focus.ts` |
| Issue types | `shared/src/types.ts` (`ScanReport`, `ScanIssue`, …) |
| Finding dedupe (checks) | `scanner/src/checks/dedupe.ts` |
| Cross-viewport dedupe | `scan-runner.ts` `dedupeCrossViewportIssues` |
| Contrast FP triage | `scanner/src/contrast-triage.ts` |
| Auto-fix hints | `scanner/src/autofix.ts` + `POST /api/v1/scan/autofix-hints` |
| Dashboard scan client | `dashboard/src/lib/scanner.ts` |
| JSON/CSV/PDF export | `dashboard/src/lib/exports.ts` |
| Heuristic score | `complianceScore()` in `exports.ts` |
| UI routes | Overview, Sample site, Compare, Manual AA (`AppShell.tsx`) |
| Motion | `dashboard/src/motion/*`, `hooks/useGsapReveal.ts`, `components/effects/*` |

### 1.3 API surface that exists today

| Method | Path | Behavior |
|--------|------|----------|
| `GET` | `/health` | `{ ok, service, version }` |
| `GET` | `/` | HTML help page |
| `POST` | `/api/v1/scan` | Full `ScanReport` JSON (blocking) |
| `POST` | `/api/v1/scan/stream` | NDJSON progress + complete report |
| `POST` | `/api/v1/scan/autofix-hints` | Suggestions from issues |
| `POST` | `/api/v1/scan/export` | JSON attachment of submitted report |

URL validation today: non-empty string matching `/^https?:\/\//i` only (`validateScanUrl` in `server.ts`). **No SSRF blocklist**, no private-IP/DNS rebinding checks, no allowlist.

### 1.4 Accessibility capability that exists today

**Preserve these — they are production-quality building blocks:**

1. **Site crawl** — robots/sitemaps, junk URL rejection, representative sampling, optional in-page links (`url-discovery.ts`, `scan-request.ts` options).
2. **Multi-viewport + reflow** — desktop/tablet/mobile + 320px reflow (`viewports.ts`).
3. **axe-core** integration with WCAG tag mapping (`axe-mapping.ts`).
4. **12 builtin heuristic modules** (`checks/builtin/index.ts`): document-meta, landmarks-headings, images-media, frames-embeds, links-controls, forms-inputs, fieldsets, tables-lists, time-motion-media, robust-dom, svg-inline, aria-live-hidden.
5. **Plugin drop-in** — `*.check.ts` + `npm run sync-plugins`.
6. **WCAG 2.2 registry** — 87 criteria with automation level, auto-fix eligibility, UX focus prompts; methodology docs are honest about non-conformance claims.
7. **Contrast false-positive suppression** via in-page re-measurement.
8. **Cross-viewport + check-level dedupe**.
9. **NDJSON streaming** with heartbeats (dashboard activity log + HUD).
10. **WAF/Cloudflare tuning** — custom UA, extra headers, wait strategy, timeouts.
11. **Plesk technical-domain interstitial dismissal** (browser automation only — **not** Plesk server inventory API).
12. **Dashboard UX** — branded shell, GSAP/Framer Motion with `prefers-reduced-motion`, Compare paste-JSON, Manual AA guide, client JSON/CSV + thin jsPDF.

### 1.5 What is missing vs enterprise product spec

| Enterprise capability | Current state | Gap severity |
|----------------------|---------------|--------------|
| Invitation auth + Google/Microsoft SSO | None | **Blocker** |
| Roles (Super Admin, Dev, Sales Manager/Rep, Read-Only) | None | **Blocker** |
| PostgreSQL + Prisma persistence | Ephemeral reports; demo uses `localStorage` (`SitePage.tsx`) | **Blocker** |
| BullMQ/Redis background jobs | Sync in-request browser (timeouts, no concurrency control) | **Blocker** |
| SSRF-hardened scanning | http(s) regex only | **Blocker** (security) |
| Sales scan workflow + presets | Free-form HomePage form only | High |
| Plesk read-only multi-server inventory | Only staging interstitial bypass | High |
| Server PDF reports (Playwright HTML) | Client jsPDF text dump | High |
| Email delivery of reports | None | High |
| Sales opportunities CRM-lite | None | High |
| Monitoring / regression schedules | Compare is manual paste only | High |
| Remediation dashboard (ticketed disposition) | Report view + docs workflow only | Medium–High |
| Finding dedupe across **scans/sites** (canonical fingerprint DB) | Per-scan only | Medium |
| Health scoring (durable, weighted, trendable) | Client `complianceScore` heuristic | Medium |
| Docker / compose production packaging | None | Medium |
| Comprehensive automated tests | None | Medium |
| Zod (or equivalent) request schemas | Ad-hoc parsing | Medium |

### 1.6 Security concerns (current)

1. **SSRF** — Any authenticated (or unauthenticated, if key unset) caller can force Playwright to fetch arbitrary http(s) URLs, including cloud metadata and internal hosts.
2. **Optional API key** — When `SCANNER_API_KEY` is empty, all scan endpoints are open (`server.ts` middleware). Documented for localhost; unsafe if exposed.
3. **CORS `app.use(cors())`** — Reflects all origins; fine for local OSS, wrong for enterprise multi-tenant API.
4. **Secrets in Vite** — `VITE_SCANNER_KEY` is build-time public to the browser; acceptable only as a weak shared secret for a trusted LAN, not as user auth.
5. **No rate limits / job quotas** — Concurrent Chromium launches can DoS the host.
6. **Report content** — Exports may include URLs, selectors, HTML snippets, screenshots; no retention/ACL model yet (`SECURITY.md` already warns).
7. **`--no-sandbox` Chromium** — Common in containers; requires hardened host isolation when multi-tenant.

### 1.7 Data model gaps (no DB today)

Target entities (to introduce in Phase 2–3; **not implemented**):

- `User`, `Invitation`, `IdentityProviderAccount`, `Session` / refresh tokens  
- `Organization` / tenant (if multi-org later; start single-tenant for Seven Mountains)  
- `Role` + membership  
- `Site`, `SitePreset`, `ScanJob`, `ScanReport` (persist `ScanReport` JSON + normalized findings)  
- `Finding` (fingerprint, status, assignee, remediation notes)  
- `Opportunity` (sales), `ReportDelivery` (email/PDF), `MonitorSchedule`, `PleskServer` inventory cache  

Existing `ScanReport` / `ScanIssue` in `shared/src/types.ts` should remain the **canonical scan artifact schema**; Prisma models wrap/store them rather than replace field names carelessly.

### 1.8 Package compatibility notes (recommended additions — Phase 2+)

Do **not** install these in Phase 1. Compatibility guidance for later phases:

| Package | Guidance for this repo |
|---------|------------------------|
| Node | Pin CI + Docker to **20 LTS or 22 LTS**; local Node 24 works for build today but is not the production target. |
| Prisma | Latest 6.x with PostgreSQL; place schema in new `prisma/` at repo root or `packages/db` — avoid forking `shared` types. |
| BullMQ + ioredis | Worker process separate from HTTP; reuse `runScan` from `scan-runner.ts`. |
| Redis | Required for BullMQ; also optional scan progress pub/sub. |
| Zod | Add for Express body validation (`scan-request.ts` replacement) and shared API DTOs; keep aligned with `ScanOptions`. |
| Playwright | Already **1.59.x** — keep for scan + later HTML→PDF; share browser binary install in Docker image. |
| axe-core | Via `@axe-core/playwright` **4.11.x** — preserve; bump cautiously with regression fixtures. |
| Auth | Prefer proven stack (e.g. Auth.js / custom OIDC + invitation tokens); do not bolt SSO onto `VITE_SCANNER_KEY`. |
| Email | Provider TBD (SMTP / transactional API) — needs user choice. |
| Express | Stay on 4.x until auth middleware design is stable; or migrate HTTP to a thin Fastify layer only if needed. |

### 1.9 Adapt recommended workers structure to THIS repo

Avoid a greenfield “packages/api + packages/workers + packages/web” rewrite.

**Recommended evolution (minimal abstraction):**

```
ada-widget/                         # keep npm workspaces
  shared/                           # types + WCAG registry (extend DTOs)
  scanner/                          # KEEP as scan engine library + optional CLI
    src/scan-runner.ts              # called by workers
    src/server.ts                   # shrink to health OR deprecate after api/
  api/                              # NEW workspace: Express (or keep scanner as API host)
    src/routes/                     # auth, scans, sites, reports…
    src/queue/                      # BullMQ producers
  worker/                           # NEW workspace: BullMQ consumers → runScan()
  dashboard/                        # KEEP Vite app; add auth-aware routes
  prisma/                           # NEW schema + migrations
  docker/                           # NEW compose: api, worker, postgres, redis, ui
  docs/                             # extend
```

**Rule:** One scan engine (`scanner`), one UI (`dashboard`), one schema (`prisma`). Do not duplicate axe/check pipelines.

---

## 2. Phased roadmap (1–8)

### Phase 1 — Audit & plan *(this deliverable)*

| | |
|--|--|
| **Goal** | Honest inventory + roadmap mapped to real paths |
| **Touchpoints** | `IMPLEMENTATION_PLAN.md`, `docs/architecture.md`, `docs/implementation-checklist.md`, `CHANGELOG.md` |
| **Depends on** | — |
| **Risks** | Spec drift if product priorities change |
| **Acceptance** | Plan cites existing modules; no invented endpoints; baseline build recorded; Phase 2 entry criteria clear |

---

### Phase 2 — Foundation: security, persistence, jobs, validation — **DONE (code)** / runtime verify pending

| | |
|--|--|
| **Goal** | Make scanning safe enough and durable enough for internal production use |
| **Delivered** | `scanner/src/ssrf.ts` + tests; `database/` Prisma; `api/` invitation sessions + RBAC + Zod + BullMQ enqueue + SSE; `worker/` → `runScan`; Compose + `.env.example`; dashboard job client with legacy fallback |
| **Preserve** | `runScan`, checks registry, NDJSON legacy path, `ScanReport` schema |
| **Acceptance progress** | Build green; SSRF tests green; enqueue/persist/SSE implemented; Docker migrate **Blocked** on host without daemon |
| **Remaining Phase 2 polish** | Run `docker:up` + `db:migrate` + seed + one queued scan smoke on a machine with Docker; optional CSRF hardening |

**Phase 2 was implemented as:**

1. ~~SSRF~~ → `scanner/src/ssrf.ts` (API + worker + legacy server).  
2. ~~Fail-closed~~ → `api` production env + legacy `scanner/src/env.ts`.  
3. ~~Prisma~~ → `database/prisma` (`User`, `Invitation`, `Session`, `Website`, `ScanJob`, `ReportArtifact`, …).  
4. ~~BullMQ worker~~ → `worker` imports `runScan`; `POST /api/v1/scans` returns `jobId`.  
5. ~~Dashboard~~ → job SSE/polling with legacy NDJSON fallback.

---

### Phase 3 — Identity, invitations, roles, SSO — **PARTIAL**

| | |
|--|--|
| **Goal** | Invitation-only access; Google/Microsoft SSO; RBAC |
| **Done** | OIDC start/callback; AuthAccount link; invitation-only SSO; CSRF middleware; invite token non-echo in prod + regenerate; `SSO_DEV_MOCK` |
| **Remaining** | First-class dashboard login/invite screens; IdP app registration in real tenants; invite email send; broader auth integration tests |
| **Depends on** | Phase 2 DB |
| **Acceptance progress** | Server paths ready; live SSO **Blocked** without OAuth client credentials |

---

### Phase 4 — Sales workflow, presets, opportunities — **CORE DONE**

| | |
|--|--|
| **Goal** | Sales-led scan presets, opportunity tracking, branded report handoff |
| **Done** | `Prospect` / `SalesOpportunity` / `Market`; sales scan API; presets; ACL; Sales portal UI; recommendations; PDF handoff |
| **Remaining** | Richer team admin UI for markets; invite email; Docker smoke; Seven Mountains branding |
| **Preserve** | Existing scan option semantics via preset→`ScanOptions` mapping |
| **Acceptance progress** | Code complete; runtime e2e **Blocked** without Docker |

---

### Phase 5 — Reporting: Playwright PDF, email, health scores — **MOSTLY DONE (core path)**

| | |
|--|--|
| **Goal** | Server-rendered HTML→PDF; email delivery; durable health score |
| **Done** | `reporting/` package; executive+technical PDFs; local storage; SMTP/console email; worker wire-up; API downloads; score already versioned (`SCORE_VERSION`) |
| **Remaining** | Real S3 adapter; branded Seven Mountains assets; richer templates; email invite delivery; e2e smoke with Docker |
| **Note** | Implemented ahead of Phase 4 sales CRM per product priority |

---

### Phase 6 — Plesk inventory, monitoring, remediation

| | |
|--|--|
| **Goal** | Read-only multi-server Plesk inventory; scheduled monitoring; remediation workspace |
| **Done (inventory slice)** | `@global-wcag/plesk` mock+REST; encrypted credentials; inventory sync/UI; markets admin |
| **Done (Phase 7 monitoring/remediation)** | Schedules + `scheduled-monitoring`; compare + methodology drift; findings workflow + auto-verify; portfolio API/UI; Plesk syncSchedule tick; `docs/monitoring.md` |
| **Remaining** | Richer `ComparePage` UX for stored regressions; custom cron parser beyond thin schedule helper; rate-limit/audit polish (Phase 8) |
| **Depends on** | Phases 2–5 |
| **Risks** | Plesk API version variance; false regression noise (mitigated with drift flags) |
| **Acceptance** | Inventory + scheduled re-scan deltas + remediation statuses **met** in code/unit tests; Docker e2e **Blocked** |

---

### Phase 7 — Hardening, tests, docs, Docker production

| | |
|--|--|
| **Goal** | Production packaging and verification |
| **Touchpoints** | Expand CI (lint, unit, Playwright smoke); Docker multi-stage; runbooks in `docs/`; threat model update in `SECURITY.md`; rate limits; audit logs |
| **Depends on** | Features from 2–6 stable |
| **Risks** | Flaky e2e; oversized images |
| **Acceptance** | CI green with tests; compose up documented; security checklist signed off |

---

### Phase 8 — Production hardening (+ polish)

| | |
|--|--|
| **Goal** | Security/ops hardening, packaging, docs, CI evidence |
| **Done** | Rate limits; AuditLog; SSRF coverage review; security headers; admin health; Compose/staging; worker health; ops docs; CI lint+tests; npm-audit residual doc |
| **Remaining polish** | Seven Mountains branded assets; full ESLint; live GA4 consent UI if required; Docker e2e when engine available |
| **Depends on** | Phase 7 |
| **Risks** | Declaring production-ready without smoke e2e / secrets / staging soak |
| **Acceptance** | Stakeholder UAT; known limitations documented; no launch claim without evidence |

---

## 3. Dependency graph (high level)

```mermaid
flowchart TD
  P1[Phase 1 Audit] --> P2[Phase 2 Foundation]
  P2 --> P3[Phase 3 Auth RBAC SSO]
  P3 --> P4[Phase 4 Sales presets]
  P2 --> P5[Phase 5 PDF email score]
  P4 --> P5
  P5 --> P6[Phase 6 Plesk monitor remediate]
  P3 --> P6
  P6 --> P7[Phase 7 Harden test Docker]
  P7 --> P8[Phase 8 Brand ops launch]
```

---

## 4. Explicit non-goals for early phases

- Do not rewrite the check plugin system or WCAG registry format.  
- Do not replace GSAP/Framer Motion with another animation stack.  
- Do not claim full WCAG conformance coverage from automation alone (`docs/methodology.md`).  
- Do not treat `plesk-bypass.ts` as inventory integration.  
- Do not install Prisma/BullMQ/Redis until Phase 2 implementation starts.

---

## 5. Related documents

- Checklist: [`docs/implementation-checklist.md`](docs/implementation-checklist.md)  
- Architecture (current vs target): [`docs/architecture.md`](docs/architecture.md)  
- Setup: [`docs/setup.md`](docs/setup.md)  
- Security policy: [`SECURITY.md`](SECURITY.md)  
- Changelog: [`CHANGELOG.md`](CHANGELOG.md)
