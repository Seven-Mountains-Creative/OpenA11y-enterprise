import type { Page } from "playwright";
import { runRegisteredChecks, listRegisteredChecks } from "./registry.js";
import type { CustomFinding } from "./types.js";
import {
  buildPrincipleCoverageChecklists,
  buildWcag22NewCriterionStubs,
  type WcagConformanceScope,
} from "./wcag22-registry-stubs.js";
import { dedupeFindings } from "./dedupe.js";

export type { CustomFinding, AccessibilityCheckModule } from "./types.js";
export { defineCheck } from "./types.js";
export { listRegisteredChecks, runRegisteredChecks } from "./registry.js";
export type { WcagConformanceScope } from "./wcag22-registry-stubs.js";

export interface ExtendedCustomCheckOptions {
  /** When true, emit four principle-level WCAG 2.2 manual checklist rows (governance). */
  includeWcagPrincipleChecklists?: boolean;
  /** When true, emit manual_template stub per WCAG 2.2 new success criterion in scope. */
  includeWcag22NewStubs?: boolean;
  /** Which conformance levels appear in principle checklists and new-criterion stubs. */
  wcagConformanceScope?: WcagConformanceScope;
  /**
   * When false, skip principle checklists and WCAG 2.2 new stubs (e.g. after the first viewport)
   * so multi-viewport scans do not duplicate the same manual rows.
   */
  emitRegistryStubs?: boolean;
}

/**
 * In-page heuristics (registered check modules) plus optional registry-driven review stubs.
 * Results are assisted / manual evidence, not proof of conformance.
 */
export async function runExtendedCustomChecks(
  page: Page,
  opts?: ExtendedCustomCheckOptions
): Promise<CustomFinding[]> {
  const scope = opts?.wcagConformanceScope ?? "A+AA";
  const principleOn = opts?.includeWcagPrincipleChecklists === true;
  const newStubsOn = opts?.includeWcag22NewStubs === true;
  const regOn = opts?.emitRegistryStubs !== false;

  const automated = await runRegisteredChecks(page);
  const registry: CustomFinding[] = [
    ...(regOn && principleOn ? buildPrincipleCoverageChecklists(scope) : []),
    ...(regOn && newStubsOn ? buildWcag22NewCriterionStubs(scope) : []),
  ];

  return dedupeFindings([...automated, ...registry]);
}

/** Backward-compatible name used by `scan-runner`. */
export const runCustomChecks = runExtendedCustomChecks;
