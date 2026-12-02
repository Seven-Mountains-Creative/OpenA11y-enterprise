# Enterprise API surface

Base: API process (default `:8787`). Auth: session cookie or (dev) open auth.

## Public

| Method | Path | Notes |
|--------|------|-------|
| GET | `/health` | Liveness |
| GET | `/ready` | Process ready |

## Auth `/api/v1/auth`

login, logout, csrf, me, invitations, accept-invitation, oauth start/callback, providers, SSO_DEV_MOCK

## Scans `/api/v1/scans`

POST create (SSRF + rate limits), list, get (+ comparison), report JSON, PDF downloads, SSE events

## Sales `/api/v1/sales`

prospects, opportunities, markets (subset), sales scans

## Plesk `/api/v1/plesk`

servers CRUD-ish, test, sync, inventory, bulk (SSRF on queue_scans)

## Monitoring `/api/v1/monitoring`

portfolio (incl. `inFlightScan` on attention rows), website config, comparisons, run-now (409 if already in-flight), cancel queued scan-job

## Remediation `/api/v1/remediation`

findings CRUD-ish, comments, verify-scan

## Admin `/api/v1/admin`

health (DB/Redis/queues/counts), audit tail, config surfaces — `admin:system`

## Markets `/api/v1/markets`

market create/list/assign (Super Admin manage)
