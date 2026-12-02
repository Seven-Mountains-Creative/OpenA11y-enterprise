import type { Page } from "playwright";

export interface CustomFinding {
  ruleId: string;
  wcag: string;
  description: string;
  severity: "minor" | "moderate" | "serious" | "critical";
  selector?: string;
  html?: string;
  /** Optional steps for `manual_template` rows (otherwise scan-runner uses defaults). */
  reproductionSteps?: string[];
  /** When `manual_template`, scan-runner maps to that source and default `needs_review`. */
  scanSource?: "custom" | "manual_template";
  issueStatus?: "warning" | "needs_review" | "fail";
  /** Cross-origin / vendor embed — reported honestly, not silently skipped. */
  thirdParty?: boolean;
}

/**
 * One accessibility check module. Built-in checks live under `builtin/`; community
 * checks go in `plugins/*.check.ts` and are listed in `plugins/index.ts` (or via
 * `npm run sync-plugins`).
 */
export interface AccessibilityCheckModule {
  /** Stable slug used in logs and docs (e.g. `document-meta`). */
  id: string;
  /** Human-readable label for contributors. */
  name: string;
  /** Primary WCAG success criterion IDs this check often maps to. */
  wcagCriteria?: string[];
  /** Tags for filtering docs (e.g. `forms`, `keyboard`). */
  tags?: string[];
  /** Set `false` to ship a module but keep it off until ready. */
  enabled?: boolean;
  run: (page: Page) => Promise<CustomFinding[]>;
}

export type CheckModuleInput = AccessibilityCheckModule;

/** Small helper so plugin files get a consistent shape and defaults. */
export function defineCheck(module: CheckModuleInput): AccessibilityCheckModule {
  if (!module.id?.trim()) throw new Error("defineCheck: id is required");
  if (!module.name?.trim()) throw new Error("defineCheck: name is required");
  if (typeof module.run !== "function") throw new Error("defineCheck: run(page) is required");
  return {
    enabled: true,
    ...module,
  };
}
