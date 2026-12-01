# Dependency audit residual risk

Captured during Phase 8 hardening.

## Procedure used

```bash
npm audit
# optional safe fixes (avoid --force unless reviewed):
npm audit fix
```

## Status

At hardening start: **26** advisories. After `npm audit fix` (no `--force`): **12** remaining (1 low, 4 moderate, 6 high, 1 critical) — including a Zod major-upgrade advisory that requires `audit fix --force` (breaking; deferred).

**Safe fixes:** re-run `npm audit fix` without `--force` and verify `npm test` + `npm run build`. Do **not** blindly `npm audit fix --force`.

## Residual acceptance

- Production runtime should pin reviewed lockfile
- Re-audit on each release
- Prefer upgrading direct deps when advisories map to reachable network paths (Express, etc.)

This document does **not** claim zero CVEs.
