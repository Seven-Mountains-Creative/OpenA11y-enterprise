# Security (application)

Companion to root `SECURITY.md` (vulnerability reporting).

## Controls implemented (verified in code)

| Control | Where |
|---------|--------|
| SSRF URL validation + redirect probe | `scanner` `validateScanTargetUrl`; used by scans, sales, bulk inventory, monitoring run-now, remediation verify; worker re-validates |
| Session httpOnly cookie + CSRF double-submit | `api` session + csrf middleware |
| RBAC permissions | `shared/roles.ts` + `requirePermission` |
| Rate limits | Login (15m), scan routes (hourly), per-domain crawl budget |
| Audit log | `AuditLog` for login/invite/scan/report/Plesk/monitoring/remediation |
| Security headers | nosniff, frame deny, restrictive CSP on API, HSTS when secure |
| Secret redaction | Structured logger redacts password/token/apiKey fields |
| Encrypted Plesk credentials | AES-GCM; never in job payloads or browser |
| Prod fail-closed secrets | `SESSION_SECRET`, `DATABASE_URL`, `REDIS_URL` required in production |

## Residual risks

- In-memory rate limits are **per process** (use edge/WAF or Redis limiter for multi-replica)
- Worker Chromium runs with `--no-sandbox` in containers (common Playwright constraint)
- `npm audit` may report transitive advisories — see checklist for current residual note
- S3 report storage is stubbed; local disk PDFs need host backup
- Live OIDC depends on correctly registered apps + hosted domain policies

## Privacy / analytics

Optional GA4/GTM must be **explicit opt-in** and must **not** receive scanned URLs, prospect PII, or findings. Default builds inject **no** third-party analytics scripts.
