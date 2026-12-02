# Developer user guide — monitoring & remediation

For Development Team and Super Admins working hosted sites in OpenA11y.

## What this is / is not

- **Is:** Internal workflow to track accessibility findings across scheduled scans, compare against baselines, and verify remediations.
- **Is not:** A legal WCAG conformance certificate, scare score, or tool that changes the customer’s site. **You** (or the client’s CMS) change the site; OpenA11y only re-crawls.

## Typical flow

1. Import sites via Plesk sync (**Hosted sites**) or create via a scan.
2. Open **Monitoring** → enable weekly/daily schedule with a modest `maxPages` budget.
3. After scans complete, open **Findings** from Monitoring Attention or Hosted sites (open/new counts also show there). Findings is not a side-nav item.
4. Assign yourself, set status to *Remediation in progress*, add notes.
5. After the live site is fixed, click **Queue verification scan**.
6. If the finding fingerprint is gone, status becomes *Resolved* (auto-verified). If it returns later, it re-opens.

## Exceptions & false positives

Moving to **Accepted exception** or **False positive** requires a **documented reason** (min ~8 characters). Reasons are stored in status history.

## Reading comparisons

On a completed scan job payload, `comparison` shows new/resolved/persistent counts and `methodologyDrift`. If drift is true (e.g. maxPages changed), do **not** treat score drops as silent regressions — re-baseline intentionally.

## Permissions

| Action | Who |
|--------|-----|
| Configure schedules / run now | Super Admin, Dev Team |
| Update finding workflow | Super Admin, Dev Team |
| Read portfolio / findings | Dev, Super Admin, Sales (read), Read-Only |

See also [monitoring.md](monitoring.md) and [plesk-integration.md](plesk-integration.md).
