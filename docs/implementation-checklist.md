# Implementation checklist — OpenA11y enterprise transformation

Updated: **Phase 8 production hardening (2026-12-01)**.

Legend: **Done** · **Partial** · **Todo** · **Blocked**

## Docker / smoke

| Check | Result |
|-------|--------|
| Docker Desktop engine | **Blocked** — daemon pipe missing (retried Phase 8) |
| compose migrate / seed / e2e scan | **Blocked** |

## Phase 8

| Item | Status |
|------|--------|
| Rate limits (login/scan/domain) | Done |
| Audit logging | Done |
| SSRF on all enqueue entry points | Done (worker still re-validates) |
| CSP/CORS/cookie/header review | Done |
| Secret redaction in logs | Done |
| Admin health API + UI | Done |
| Compose/Dockerfile harden + staging overlay | Done |
| Worker health endpoint | Done |
| Ops docs set | Done |
| CI build+test+lint | Done |
| npm audit residual documented | Done (`docs/npm-audit.md`) |
| Full ESLint/Prettier suite | Partial (lightweight lint only) |
| Consent-gated GA4/GTM implementation | Partial (default off; placeholders only) |
| Platform axe CI on dashboard | Todo (login already labeled; manual AA target) |

## Phases 1–7

| Area | Status |
|------|--------|
| Foundation / auth / reporting / sales | Done |
| Plesk inventory | Done (live verify needs operator) |
| Monitoring + remediation | Done |

## Build / tests (Phase 8 evidence)

| Check | Result |
|-------|--------|
| `npm run build` | **Passed** |
| Unit tests | **Passed** 21/21 (shared 6, scanner 6, reporting 2, plesk 4, api 3) |
| `npm run lint` | **Passed** (secret footgun scan) |
| `npm audit` after safe fix | **12 residual** (documented; not zero) |
| Docker e2e | **Blocked** |

## Definition of Done scorecard (candid)

| DoD item | Status |
|----------|--------|
| Core product paths implemented | **Pass** (code) |
| Automated unit tests green | **Pass** |
| Docker e2e proof | **Blocked** |
| Zero npm audit findings | **Fail** (12 residual; documented) |
| Production secrets/OIDC/SMTP/Plesk live | **Blocked** (needs operator inputs) |
| “Production ready” claim | **Not claimed** without Docker e2e + secrets + staging soak |
