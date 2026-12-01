# Deployment

Verified against this repository’s Compose files and Dockerfiles (Phase 8).

## Prerequisites

- Node **≥20** for local enterprise mode
- Docker Engine (Compose v2+) for containerized Postgres/Redis/api/worker
- Secrets via `.env` (never commit real values) — template: `.env.example`

## Local enterprise (recommended for smoke)

```bash
cp .env.example .env
docker compose up -d postgres redis
npm ci
npm run db:migrate && npm run db:seed
npm run dev:enterprise
```

Dashboard: `http://localhost:5173` (Vite proxies `/api` → API `:8787`).

## Container full stack

```bash
docker compose up --build
```

- API health: `GET /health` (liveness)
- Admin deep health: `GET /api/v1/admin/health` (Super Admin)
- Worker health: `GET :8790/health` when `WORKER_HEALTH_PORT` set

## Staging overlay

```bash
docker compose -f docker-compose.yml -f docker-compose.staging.yml up --build
```

Staging overlay closes published DB/Redis ports, forces `ALLOW_DEV_OPEN_AUTH=0`, `COOKIE_SECURE=1`. **TLS termination and DNS are operator-owned** (not provided by this compose file).

## Production notes (honest)

This repo provides a **prod-compatible skeleton**, not a certified managed platform:

- Set strong `SESSION_SECRET`, `CREDENTIALS_ENCRYPTION_KEY`, DB/Redis passwords
- Fail-closed: production rejects missing secrets (`loadApiConfig`)
- Put API behind HTTPS reverse proxy; set `CORS_ORIGIN` to the dashboard origin
- Keep Redis **dedicated** to BullMQ
- Tune `WORKER_CONCURRENCY` carefully (browsers are heavy)
- Run migrations before rolling api/worker

## Images

| Image | User | Notes |
|-------|------|-------|
| `docker/Dockerfile.api` | `node` | Multi-stage Node 22 slim |
| `docker/Dockerfile.worker` | `pwuser` | Playwright Jammy base + Chromium |

Compose includes example memory/CPU `deploy.resources.limits` (Compose Swarm/compatible engines may enforce; Docker Desktop may ignore — treat as documentation).
