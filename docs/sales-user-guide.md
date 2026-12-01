# Sales portal user guide

OpenA11y sales workflow for Seven Mountains Creative / Seven Mountains Media.

## Who can use it

| Role | Launch sales scans | See prospects | Notes |
|------|--------------------|---------------|-------|
| Sales Representative | Own | Own only | Default report recipient = your login email |
| Sales Manager | Yes | Own + market team | Assign markets via `UserMarket` |
| Development Team / Super Admin | Yes (incl. Custom preset) | All | Pricing config permission |
| Read-Only Viewer | No | No sales portal | Overview read-only |

## Sign in

1. Open the dashboard → **Sign in** (`/login`).
2. Use invitation password **or** Google/Microsoft SSO when configured.
3. **DEV MOCK SSO** appears only when `SSO_DEV_MOCK=1` (never production).
4. Accept invites at `/accept-invite?token=…`.

Cookie sessions use CSRF: the UI fetches `/api/v1/auth/csrf` before mutations.

## New sales scan

1. Open **Sales portal**.
2. Enter website URL, business name, optional prospect contact (name/email).
3. Prospect email is **never** used for automatic report delivery.
4. Choose preset: Quick / Standard Sales Audit / Comprehensive / Custom (admin/dev).
5. Choose WCAG 2.2 scope (A / AA / AAA).
6. Check **authorization acknowledgement**.
7. Optionally email PDFs to **your** account email.
8. Launch — job is SSRF-validated, queued, scanned, PDFs generated, opportunity updated.

## Opportunities

Statuses: New prospect → Scan scheduled → Scan complete → Report sent → Discovery → Proposal → Negotiation → Won / Lost / Follow-up.

Recommendations are **evidence-based service categories** from findings (keyboard, forms, contrast, etc.). They are scoping hints — **not** legal risk scores or scare claims.

Pricing estimates appear only when a user with `sales:pricing_config` sets them, and are labeled as estimates.

## Disclaimers

Automated and assisted checks **do not prove WCAG conformance**. Complete processes and manual verification remain required before any conformance claim. See [methodology.md](methodology.md).

## API (for integrations)

- `POST /api/v1/sales/scans` — create prospect + opportunity + job  
- `GET /api/v1/sales/opportunities` — list (scoped by role)  
- `GET /api/v1/sales/opportunities/:id`  
- `PATCH /api/v1/sales/opportunities/:id` — status/notes/pricing  
- `POST /api/v1/sales/opportunities/:id/sync-from-scan` — refresh recommendations  
- PDF: `GET /api/v1/scans/:jobId/reports/executive.pdf` (and `technical.pdf`)
