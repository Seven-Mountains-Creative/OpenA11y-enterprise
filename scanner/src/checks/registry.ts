import type { Page } from "playwright";
import { BUILTIN_CHECKS } from "./builtin/index.js";
import { dedupeFindings } from "./dedupe.js";
import { PLUGIN_CHECKS } from "./plugins/index.js";
import type { AccessibilityCheckModule, CustomFinding } from "./types.js";

export function listRegisteredChecks(): AccessibilityCheckModule[] {
  return [...BUILTIN_CHECKS, ...PLUGIN_CHECKS].filter((m) => m.enabled !== false);
}

/** Run every enabled check module against the current page. */
export async function runRegisteredChecks(page: Page): Promise<CustomFinding[]> {
  const modules = listRegisteredChecks();
  const chunks = await Promise.all(
    modules.map(async (mod) => {
      try {
        return await mod.run(page);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return [
          {
            ruleId: `check-runtime-error-${mod.id}`,
            wcag: "4.1.2",
            description: `Check module "${mod.id}" threw: ${msg}`,
            severity: "serious" as const,
            issueStatus: "warning" as const,
          },
        ];
      }
    })
  );
  return dedupeFindings(chunks.flat());
}
