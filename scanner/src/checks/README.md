# Accessibility check modules

| Folder / file | Who edits it | Purpose |
|---------------|--------------|---------|
| `builtin/index.ts` | Core maintainers | Shipped heuristics |
| `plugins/*.check.ts` | Anyone | Drop-in community checks |
| `plugins/index.ts` | You or `npm run sync-plugins` | Plugin import list |
| `registry.ts` | Rarely | Runs all enabled modules |
| `types.ts` | Rarely | `CustomFinding`, `defineCheck()` |

**Add a check:** see [docs/extending-checks.md](../../../docs/extending-checks.md).
