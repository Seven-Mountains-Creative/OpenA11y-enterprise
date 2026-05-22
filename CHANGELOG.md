# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - 2026-05-21

### Added

- Open-source monorepo: Playwright scanner API, React dashboard, shared WCAG registry
- Site crawl mode (sitemap, robots.txt, duplicate-path sampling)
- Extensible check plugins under `scanner/src/checks/plugins/`
- Contrast false-positive suppression via in-page re-measurement
- OpenA11y-branded dashboard with GSAP motion and Aceternity-inspired effects
- CI workflow, CONTRIBUTING guide, SECURITY policy, `.env.example`

### Removed

- WordPress plugin (web crawler + dashboard only)

### Fixed

- `__name is not defined` in Playwright `page.evaluate` when using tsx keepNames
- Elementor-heavy noise: duplicate IDs, aria-live, tel/mailto noopener, SVG spinners
- Cross-viewport issue deduplication

[0.1.0]: https://github.com/your-org/open-a11y-crawler/releases/tag/v0.1.0
