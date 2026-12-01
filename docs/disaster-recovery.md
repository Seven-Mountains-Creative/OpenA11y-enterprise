# Disaster recovery (DR)

Based on current persistence layout — not a full enterprise DR program.

## What to back up

| Asset | Location | Criticality |
|-------|----------|-------------|
| PostgreSQL | Compose volume `pgdata` / managed DB | **Critical** — users, jobs, findings, reports JSON, Plesk config ciphertext |
| Redis AOF | Compose volume `redisdata` | Medium — job queues; scans can be re-queued |
| Local PDF storage | `REPORT_STORAGE_DIR` (default `.data/reports`) | High if S3 unused |
| `.env` / secrets | Operator secret store | **Critical** — include `CREDENTIALS_ENCRYPTION_KEY` or Plesk creds are unrecoverable |

## Suggested cadence

- Daily Postgres logical dump (`pg_dump`) retained ≥30 days
- Weekly volume snapshot where available
- After each key rotation, re-encrypt or re-enter Plesk credentials

## Restore sketch

1. Provision empty Postgres + Redis.
2. Restore dump / snapshot.
3. Restore report files or point `REPORT_STORAGE` at durable object storage (S3 adapter still stub).
4. Deploy api/worker with matching schema (`npm run db:migrate`).
5. Verify `/health`, admin health, login, one queued scan.

## RPO/RTO

Not contractually defined in-repo. Operators must set targets. Without backups, **RPO = last successful dump**; Redis loss alone does not destroy historical reports stored in Postgres.
