# Database

- **Engine:** PostgreSQL 16 (Compose) via Prisma
- **Package:** `@global-wcag/database`
- **Migrations:** `database/prisma/migrations/*`
- **Commands:** `npm run db:generate`, `db:migrate`, `db:seed`

## Core domains

Users/sessions/invitations; Website + Plesk inventory; ScanJob + ReportArtifact; Sales Prospect/Opportunity; Monitoring config; AccessibilityFinding + ScanComparison; AuditLog.

## Notes

- Website archive preserves historical ScanJob/ReportArtifact rows
- Plesk credentials stored as ciphertext (`credentialsEnc`)
- Seed upserts Super Admin when `SEED_ADMIN_EMAIL` + `SEED_ADMIN_PASSWORD` set; optional Sales Representative when `SEED_SALES_EMAIL` + `SEED_SALES_PASSWORD` set (no wipe)
