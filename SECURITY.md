# Security Policy

## Supported versions

| Version | Supported |
| ------- | --------- |
| 0.2.x / unreleased enterprise | Yes (best effort) |
| 0.1.x | Best effort |

## Reporting a vulnerability

Please **do not** open public issues for security-sensitive reports.

1. Open a private security advisory on GitHub (preferred), or
2. Email the maintainers with a clear description, reproduction steps, and impact.

We aim to acknowledge reports within **5 business days** and will coordinate disclosure once a fix is available.

## Operational notes

- Prefer the enterprise `api` + `worker` path; legacy scanner HTTP still needs `SCANNER_API_KEY` if exposed.
- Scans execute authorized URLs in a headless browser — only scan sites you are allowed to test.
- Exported reports may contain page URLs, selectors, and snippets; treat as sensitive.
- Production must set strong `SESSION_SECRET` and `CREDENTIALS_ENCRYPTION_KEY`; disable `ALLOW_DEV_OPEN_AUTH` / `SSO_DEV_MOCK`.
- See [docs/security.md](docs/security.md) for controls inventory and residual risks.
- Dependency advisories: [docs/npm-audit.md](docs/npm-audit.md).
