# Email configuration

Implemented in `@global-wcag/reporting`.

| Env | Purpose |
|-----|---------|
| `SMTP_HOST` | If unset, console adapter logs instead of sending |
| `SMTP_PORT` | Default 587 |
| `SMTP_SECURE` | `1` for TLS |
| `SMTP_USER` / `SMTP_PASS` | Auth |
| `SMTP_FROM` | From address |

## Behavior (verified)

- Post-scan delivery emails the **requesting user** when configured — **never** prospect `contactEmail` automatically
- Sales scans respect `emailReportToRep`
- Delivery status stored on `ReportArtifact` (`emailStatus`, `emailMessageId`, `emailError`)

Real inbox delivery requires valid SMTP credentials; without them, status may be `skipped` / console.
