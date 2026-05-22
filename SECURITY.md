# Security Policy

## Supported versions

| Version | Supported |
| ------- | --------- |
| 0.1.x   | Yes       |

## Reporting a vulnerability

Please **do not** open public issues for security-sensitive reports.

1. Open a private security advisory on GitHub (preferred), or
2. Email the maintainers with a clear description, reproduction steps, and impact.

We aim to acknowledge reports within **5 business days** and will coordinate disclosure once a fix is available.

## Operational notes

- Run the scanner API on a trusted network; set `SCANNER_API_KEY` when exposing it beyond localhost.
- Scans execute arbitrary URLs in a headless browser — only scan sites you are authorized to test.
- Exported reports may contain page URLs, selectors, and snippets from target pages; handle exports accordingly.
