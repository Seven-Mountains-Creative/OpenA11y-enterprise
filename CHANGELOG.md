# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- **Phase 8 — production hardening**
  - Auth/scan/domain rate limits; `AuditLog` + sensitive-action auditing; API security headers; structured logging with secret redaction.
  - SSRF re-check on bulk inventory, monitoring run-now, remediation verification; max-pages hard cap.
  - Admin health API/UI (DB/Redis/queue depth/counts/config surfaces); worker `/health` port.
  - Compose resource notes, staging overlay, Dockerfile workspace completeness, worker healthcheck.
  - Ops docs: deployment, DR, troubleshooting, security, auth, api, database, email, reports, scanning, WCAG, scoring, npm-audit.
  - CI: build + unit tests + lightweight lint; RBAC/rate-limit/log unit tests.
  - Privacy: analytics env placeholders default off; no third-party scripts injected by default.

- **Phase 7 — recurring monitoring + remediation**
  - Schedules (daily→quarterly/custom), `WebsiteMonitoringConfig` budgets + randomized offsets.
  - BullMQ `scheduled-monitoring` + scheduler tick; thin Plesk `syncSchedule` executor.
  - Fingerprint-aligned scan compare (`shared` compare/fingerprint) with methodology-drift flags; persisted `ScanComparison`.
  - Finding workflow (`AccessibilityFinding` + history/comments/occurrences); auto-verify on subsequent scans; verification scan API.
  - Portfolio monitoring summary from DB; Monitoring + Remediation dashboard pages.
  - Docs: `docs/monitoring.md`, `docs/developer-user-guide.md`.
  - Unit tests for compare/fingerprint/methodology drift.

- **Phase 6 — read-only Plesk inventory (partial)**
  - Workspace `@global-wcag/plesk`: mock + REST clients (GET-only), AES-GCM credential crypto, `runPleskServerSync`.
  - Prisma `PleskServer`, `PleskSyncRun`, Website archive/monitoring/inventory fields; migration `20261201210000_plesk_inventory`.
  - API `/api/v1/plesk/*` (Super Admin servers; Dev inventory) + `/api/v1/markets/*` assignment UI.
  - BullMQ `plesk-sync` worker (payload = server/run ids only — crawl workers never see Plesk secrets).
  - Dashboard: Hosted sites inventory, Plesk servers admin, Markets admin.
  - Bulk inventory actions capped by `BULK_SCAN_MAX_BATCH` (default 25).
  - Docs: `docs/plesk-integration.md`; architecture/checklist/plan updated.
  - **Not in this slice:** cron sync executor, monitoring schedules, remediation workspace.

- **Dashboard auth UI + sales portal**
  - Sign-in / accept-invite pages with CSRF, password login, live SSO buttons, labeled `SSO_DEV_MOCK`.
  - Session-aware nav (user, role, sign out); Read-Only cannot launch scans.
  - Prisma `Market`, `Prospect`, `SalesOpportunity` + sales APIs with owner/market scoping.
  - Sales portal form (presets, standard, ack, prospect fields) → queue → progress → PDFs → opportunity sync.
  - Evidence-based service recommendations (no scare claims); pricing estimates gated + labeled.
  - `docs/sales-user-guide.md`.

- **Phase 3 auth hardening + reporting delivery**
  - Google Workspace + Microsoft Entra OIDC authorization-code flow; invitation-only account linking; `SSO_DEV_MOCK` path clearly labeled and production-disabled.
  - CSRF double-submit (`GET /api/v1/auth/csrf` + `X-CSRF-Token`) for cookie-session mutations.
  - Invitation tokens omitted from production create responses; admin `regenerate-token` one-time reveal.
  - `@global-wcag/reporting`: sanitized HTML templates, Playwright PDF (executive + technical), local storage (+ S3 stub), SMTP/console email, idempotent post-scan delivery.
  - API PDF download routes; dashboard Executive/Technical PDF buttons wired to real endpoints.
  - Prisma migration fields for PDF keys + email delivery status.

- **Phase 2 production foundation**
  - SSRF prevention (`scanner/src/ssrf.ts`) with DNS/IP denylist, metadata/link-local blocks, redirect probe; unit tests (6 passed).
  - Workspaces: `database` (Prisma/Postgres), `api` (invitation auth, RBAC, BullMQ enqueue, SSE), `worker` (queued `runScan`).
  - Models: User/Role, Invitation, Session, AuthAccount (SSO stub), Website, ScanJob, ReportArtifact (stores full `ScanReport` JSON + score).
  - Docker Compose skeleton (`postgres`, `redis`, `api`, `worker`) and expanded `.env.example`.
  - Dashboard job-queue client (SSE/polling) with legacy NDJSON fallback; Vite `/api` proxy.
  - Docs: `docs/development.md`; architecture/checklist/plan updated for Phase 2.
  - Build: `npm run build` passed; Docker migrate/e2e blocked when daemon unavailable.

- **Phase 1 enterprise assessment** for Seven Mountains Creative / Seven Mountains Media: repository audit and roadmap.
  - `IMPLEMENTATION_PLAN.md`, `docs/implementation-checklist.md`, architecture current-vs-target.

## [0.1.0] - 2026-05-21

### Added

- Open-source monorepo: Playwright scanner API, React dashboard, shared WCAG registry
- Site crawl mode (sitemap, robots.txt, duplicate-path sampling)
- Extensible check plugins under `scanner/src/checks/plugins/`
- Contrast false-positive suppression via in-page re-measurement
- OpenA11y-branded dashboard with GSAP motion and Aceternity-inspired effects
- CI workflow, CONTRIBUTING guide, SECURITY policy, `.env.example`

### Removed

- WordPress plugin (web crawler + dashboard only)

### Fixed

- `__name is not defined` in Playwright `page.evaluate` when using tsx keepNames
- Elementor-heavy noise: duplicate IDs, aria-live, tel/mailto noopener, SVG spinners
- Cross-viewport issue deduplication

[0.1.0]: https://github.com/your-org/open-a11y-crawler/releases/tag/v0.1.0
