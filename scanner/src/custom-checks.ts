import type { Page } from "playwright";
import { runExtendedCustomChecks } from "./checks/index.js";
import type { ExtendedCustomCheckOptions } from "./checks/index.js";

export type { CustomFinding } from "./checks/types.js";

export async function runCustomChecks(
  page: Page,
  opts?: ExtendedCustomCheckOptions
): Promise<import("./checks/types.js").CustomFinding[]> {
  return runExtendedCustomChecks(page, opts);
}

export interface ReflowMetrics {
  horizontalOverflowCssPx: number;
  wcag: "1.4.10";
  note: string;
}

export async function measureReflow(page: Page): Promise<ReflowMetrics> {
  return page.evaluate(() => {
    const scrollWidth = document.documentElement.scrollWidth;
    const clientWidth = document.documentElement.clientWidth;
    return {
      horizontalOverflowCssPx: Math.max(0, scrollWidth - clientWidth),
      wcag: "1.4.10",
      note:
        "Reflow heuristic: horizontal overflow at 320px width suggests review for two-dimensional scrolling (exceptions exist).",
    };
  });
}
