# Troubleshooting

| Symptom | Likely cause | Action |
|---------|--------------|--------|
| Docker `dockerDesktopLinuxEngine` pipe missing | Engine not running | Start Docker Desktop; smoke is **Blocked** until then |
| `Queue unavailable` on scan create | Redis down / wrong `REDIS_URL` | `docker compose up -d redis`; check admin health |
| Login 401 after seed | Seed skipped / wrong password | Set `SEED_ADMIN_*` and re-run `npm run db:seed` |
| 429 Too many requests | Rate limits | Wait / raise `RATE_LIMIT_*` env (restart API) |
| Scan fails SSRF | Private IP / localhost / bad redirect | Only scan authorized public targets |
| PDF missing | Worker still generating / Playwright fail | Check worker logs; artifact `emailStatus`/`executivePdfKey` |
| Plesk sync UNREACHABLE | Bad endpoint/creds/TLS | Use mock first; verify REST `/api/v2` on real host |
| CSRF 403 | Missing `X-CSRF-Token` | Call `GET /api/v1/auth/csrf` before mutations |
| `ALLOW_DEV_OPEN_AUTH` in prod | Misconfiguration | Must be unset/`0` when `NODE_ENV=production` |

Worker health (`:8790/health`) proves process up only — use `/api/v1/admin/health` for DB/Redis/queue depth.
