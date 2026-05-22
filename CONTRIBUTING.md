# Contributing

Thank you for helping make accessibility tooling easier for everyone.

## Development setup

```bash
npm install
npm run setup
npm run dev
```

Run `npm run build` before opening a PR to confirm TypeScript compiles in all workspaces.

## Adding a new automated check

The preferred path for community checks:

1. Add `scanner/src/checks/plugins/<name>.check.ts` using `defineCheck()` from `../types.js`.
2. Run `npm run sync-plugins` from the repo root (regenerates `plugins/index.ts`).
3. Scan a test URL via the dashboard and confirm findings look correct.
4. Document non-obvious false positives in the check description or in `docs/extending-checks.md`.

To contribute a **built-in** check (maintained by core team), add `scanner/src/checks/<name>.ts` and register it in `scanner/src/checks/builtin/index.ts`.

## Code style

- Match existing TypeScript style (strict mode, ES modules, `.js` import extensions).
- Keep checks **self-contained**; share helpers only when duplication is real.
- Prefer `page.evaluate()` for DOM inspection; use `page.locator()` when you need Playwright selectors.
- Do not add comments that merely restate the code.

## Pull requests

- One feature or fix per PR when possible.
- Include a short note on how you tested (URL, viewport, before/after).
- Do not commit secrets (`.env`, API keys).

## Conduct

Be respectful and constructive. Accessibility work affects real users—prioritize accuracy and clarity over volume of findings.
