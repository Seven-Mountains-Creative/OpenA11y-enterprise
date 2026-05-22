# Example remediation workflow

1. **Triage scan** — Open the report in the dashboard or import JSON from `POST /api/v1/scan`. Tag third-party issues separately.
2. **Severity sort** — Address `critical` / `serious` keyboard, name/role/value, contrast, and motion issues first.
3. **WCAG 2.2-specific** — Schedule explicit keyboard/video passes for **2.4.11 / 2.4.12 / 2.4.13**, **2.5.7 / 2.5.8**, **3.2.6**, **3.3.7**, **3.3.8 / 3.3.9**.
4. **Assisted fixes** — Apply `semi_safe_context_required` changes in staging with visual and AT regression tests.
5. **Re-scan complete processes** — Checkout, account recovery, authenticated areas; compare JSON in the dashboard **Compare** view.
6. **Manual sign-off** — Update criterion rows to `pass` only with linked evidence (ticket URLs, recordings, checklist IDs).
7. **Publish statement** — Optional conformance claim with required components per WCAG 5.3, or partial conformance text for third-party content (5.4).
