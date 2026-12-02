import type { Page } from "playwright";
import type { CustomFinding } from "./types.js";
import {
  ibmLevelToFinding,
  mapIbmRuleToWcag,
  type IbmResultRow,
} from "./deep-audit-helpers.js";

const MAX_FINDINGS = 100;
let configured = false;

/**
 * Second accessibility engine (IBM Equal Access) — INTERNAL_DEEP only.
 * Merges violation / potentialviolation rows with axe + custom findings.
 */
export async function runIbmEqualAccessChecks(page: Page): Promise<CustomFinding[]> {
  try {
    const aChecker = await import("accessibility-checker");
    if (!configured) {
      await aChecker.setConfig({
        policies: ["IBM_Accessibility"],
        outputFormat: ["disable"],
        // Cast: package enums are string-compatible at runtime
        reportLevels: [
          "violation",
          "potentialviolation",
          "recommendation",
          "manual",
        ] as never,
        failLevels: ["violation"] as never,
      });
      configured = true;
    }

    const label = `internal-deep-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const result = await aChecker.getCompliance(page, label);
    const report = result?.report;
    if (!report || !("results" in report) || !Array.isArray(report.results)) {
      return [];
    }

    const out: CustomFinding[] = [];
    for (const row of report.results as IbmResultRow[]) {
      if (out.length >= MAX_FINDINGS) break;
      const mapped = ibmLevelToFinding(row.level);
      if (!mapped) continue;
      const ruleId = String(row.ruleId || "unknown").trim() || "unknown";
      const pathHint =
        (row.path && (row.path.dom || row.path.aria || Object.values(row.path)[0])) || undefined;
      out.push({
        ruleId: `ibm-${ruleId}`,
        wcag: mapIbmRuleToWcag(ruleId),
        description: `IBM Equal Access (${row.level}): ${row.message || ruleId}`,
        severity: mapped.severity,
        issueStatus: mapped.issueStatus,
        selector: typeof pathHint === "string" ? pathHint.slice(0, 240) : undefined,
        html: typeof row.snippet === "string" ? row.snippet.slice(0, 320) : undefined,
        reproductionSteps: [
          `Open ${page.url()}`,
          `Review IBM Equal Access rule \`${ruleId}\` (${row.level}).`,
        ],
      });
    }
    return out;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return [
      {
        ruleId: "ibm-equal-access-runtime-error",
        wcag: "4.1.2",
        description: `IBM Equal Access engine failed to run: ${msg.slice(0, 240)}`,
        severity: "moderate",
        issueStatus: "warning",
      },
    ];
  }
}
