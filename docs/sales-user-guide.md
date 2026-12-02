# Sales portal user guide

OpenA11y sales workflow for Seven Mountains Creative / Seven Mountains Media.

Experience design (Summit Lens direction, motion, and library record): [sales-experience.md](sales-experience.md).

## Who can use it

| Role | Launch sales scans | See prospects | Notes |
|------|--------------------|---------------|-------|
| Sales Representative | Own | Own only | Report PDFs email to your login address |
| Sales Manager | Yes | Own + market team | Assign markets via `UserMarket` |
| Development Team / Super Admin | Yes | All | Advanced API options / pricing config |
| Read-Only Viewer | No | No sales portal | Overview read-only |

## Sign in

1. Open the dashboard → **Sign in** (`/login`).
2. Use invitation password **or** Google/Microsoft SSO when configured.
3. **DEV MOCK SSO** appears only when `SSO_DEV_MOCK=1` (never production).
4. Accept invites at `/accept-invite?token=…`.

Cookie sessions use CSRF: the UI fetches `/api/v1/auth/csrf` before mutations.

## New sales scan (1-2-3)

In the sidebar, open **Scan a website** (`/sales`).

1. Paste the prospect **website address**.
2. Check the short permission acknowledgement.
3. Press **Scan**.

That is the whole primary form. You do **not** choose WCAG version, scan preset, depth, market, industry, or notes.

Behind the scenes the platform:

- Runs a **quick sales demo** crawl (home + up to 4 high-value pages, **5 max**) with desktop + mobile checks and WCAG 2.2 A + AA + applicable AAA rules.
- Sets the sales rep to **you** (authenticated user) and emails branded **executive** + **technical** PDFs to **your** login email.
- Derives a business name from the site hostname when none is supplied.
- Creates the prospect + opportunity and updates status when the scan finishes.

Deep full-site audits are a separate heavier mode: pass `preset: "COMPREHENSIVE"` or (Dev/Admin) `preset: "INTERNAL_DEEP"` on `POST /api/v1/sales/scans` (or use the Home scanner crawl with a higher `maxPages`). Sales UI stays on the Quick 5-page path.

Prospect contact emails are **never** used for automatic report delivery.

## Results after a scan

When the scan finishes, the sales portal shows a **sales-grade results brief** from the **same** scan job, findings, and report artifacts as the main scanner (not a fake summary):

1. **Snapshot** — automated site-health score (honest “indicator only” disclaimer), severity in plain language (“Blocks many visitors”, etc.), problem counts, coverage.
2. **What visitors struggle with** — top barriers in visitor terms for pitching fixes / redesign / monitoring (not legal risk).
3. **Proof** — real issue screenshots from the scan when captures were stored (new sales jobs request them automatically).
4. **How we can help** — evidence-based service suggestions tied to findings.
5. **Reports to share** — executive + technical PDF downloads (authorized for the owning rep / market team).

Open a **Recent prospects** row for the same richness plus status, notes, and refresh.

Severity glossary (expandable in the UI): critical = blocks many visitors; serious = hard for many; moderate = gets in the way; minor = small friction.

Statuses: New prospect → Scan scheduled → Scan complete → Report sent → Discovery → Proposal → Negotiation → Won / Lost / Follow-up.

Recommendations are **evidence-based service categories** from findings (keyboard, forms, contrast, etc.). They are scoping hints — **not** legal risk scores or scare claims.

Pricing estimates appear only when a user with `sales:pricing_config` sets them, and are labeled as estimates.

API for the brief: `GET /api/v1/sales/opportunities/:id/report` (requires `sales:opportunity` + prospect access + `report:read`).

## Disclaimers

Automated and assisted checks **do not prove WCAG conformance**. Complete processes and manual verification remain required before any conformance claim. See [methodology.md](methodology.md).

## API (for integrations)

Primary sales payload:

```json
{ "url": "https://www.example.com", "authorizedAcknowledgement": true }
```

(`websiteUrl` is accepted as an alias of `url`. Optional advanced fields such as `businessName`, `preset`, `accessibilityStandard`, contacts, and notes remain available for admin/dev integrations — they are not on the sales home screen.)

Server defaults when omitted: `preset=QUICK` (5 pages), `accessibilityStandard=WCAG22_AAA`, `emailReportToRep=true`, business name from hostname.

- `POST /api/v1/sales/scans` — create prospect + opportunity + job  
- `GET /api/v1/sales/opportunities` — list (scoped by role)  
- `GET /api/v1/sales/opportunities/:id`  
- `GET /api/v1/sales/opportunities/:id/report` — sales brief (severity, barriers, screenshots, recommendations)  
- `PATCH /api/v1/sales/opportunities/:id` — status/notes/pricing  
- `POST /api/v1/sales/opportunities/:id/sync-from-scan` — refresh recommendations  
- PDF: `GET /api/v1/scans/:jobId/reports/executive.pdf` (and `technical.pdf`) — same job ACL as owning rep / managers with read-all
