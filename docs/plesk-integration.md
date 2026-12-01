# Plesk integration (read-only)

OpenA11y inventories hosted sites from one or more Plesk servers via a **dedicated** package (`packages` layout: `plesk/` → `@global-wcag/plesk`). This is **not** the scanner’s staging interstitial helper (`scanner/src/plesk-bypass.ts`).

## Design principles

- **Read-only by design** — GET-only REST client; no DNS, hosting, WordPress, file, or config mutations.
- **Credentials isolation** — AES-256-GCM encrypted at rest (`CREDENTIALS_ENCRYPTION_KEY`). Never returned to the browser, never placed in BullMQ scan payloads, never available to crawl workers’ job data.
- **Sync jobs** carry only `{ pleskServerId, syncRunId }`. The `plesk-sync` worker decrypts credentials from Postgres inside the sync path only.
- **Archive, never purge reports** — when a domain disappears from Plesk, the `Website` is marked `archived` and monitoring is disabled. `ScanJob` / `ReportArtifact` history remains.
- **WordPress** is recorded only when Plesk reports it; absence of a flag means **unknown**, not “not WordPress” and not “is WordPress”.

## Version assumptions (verify before production)

| Assumption | Detail |
|------------|--------|
| API style | Plesk Obsidian-era REST under `{apiBaseUrl}/api/v2` |
| Domains | `GET /api/v2/domains` (array or `{ items: [] }`) |
| Server probe | `GET /api/v2/server` when available |
| Auth | `X-API-Key` preferred; HTTP Basic supported |
| TLS | Verification **on** by default (`tlsVerify: true`) |
| XML API | **Not used**. Only add behind an explicit future gated adapter if REST is unavailable on a given install |

**DoD note:** Real Plesk version/schema **must** be verified against each installed server before production cutover. Response shapes differ across builds; the REST mapper is tolerant but not a substitute for validation.

## Mock vs live

| Mode | How | UI status |
|------|-----|-----------|
| Mock | Create server with `useMock: true`, or set `PLESK_FORCE_MOCK=1` | Labeled **MOCK (dev/test — not a live Plesk connection)** / `connectionStatus: MOCK` |
| Live | `useMock: false` + encrypted API key or basic credentials | `HEALTHY` / `UNREACHABLE` / etc. after test or sync |

Never present mock as “connected production”.

## Configuration (admin)

Super Admin (`plesk:server:manage`):

- Display name, hostname, API endpoint
- Auth method (`API_KEY` | `BASIC`) + credentials (write-only)
- TLS verify, sync schedule string, tags
- Include / exclude domain filters
- Default monitoring config applied to **new** imports

Dev Team (`plesk:inventory:manage` / read): inventory dashboard, bulk actions.  
Read-Only Viewer: inventory read only.

## Sync

- Manual: `POST /api/v1/plesk/servers/:id/sync`
- Queue: BullMQ `plesk-sync` (`PLESK_SYNC_QUEUE_NAME`)
- Behavior: import domains / aliases / subscriptions / hosting status / ownership metadata / server association; dedupe by external id + domain; archive missing; store `PleskSyncRun` history

## Bulk inventory actions

`POST /api/v1/plesk/inventory/bulk` — max `BULK_SCAN_MAX_BATCH` (default **25**) website IDs per request. Queueing scans still respects `WORKER_CONCURRENCY` so hundreds of browsers are not launched at once.

## API surface

| Method | Path | Permission |
|--------|------|------------|
| GET/POST/PATCH | `/api/v1/plesk/servers`… | `plesk:server:manage` |
| POST | `/api/v1/plesk/servers/:id/test` | `plesk:server:manage` |
| POST | `/api/v1/plesk/servers/:id/sync` | `plesk:server:manage` |
| GET | `/api/v1/plesk/inventory` | `plesk:inventory:read` |
| POST | `/api/v1/plesk/inventory/bulk` | `plesk:inventory:manage` |

## Local demo (mock)

1. Ensure Postgres + Redis + migrate.
2. Sign in as Super Admin (or `ALLOW_DEV_OPEN_AUTH=1`).
3. **Plesk servers** → add server with mock checked → Test → Sync inventory.
4. **Hosted sites** → filter / bulk queue scans (capped).

## Production inputs required from operators

- Plesk API base URL(s) and confirmed REST version/schema
- Least-privilege **read-only** API credentials (prefer API key)
- Whether WordPress Toolkit endpoints are available (optional)
- Docker engine available for compose smoke (migrate/seed/e2e)
