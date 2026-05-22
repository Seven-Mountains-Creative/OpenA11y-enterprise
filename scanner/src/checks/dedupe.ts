import type { CustomFinding } from "./types.js";

const SEVERITY_RANK: Record<CustomFinding["severity"], number> = {
  minor: 0,
  moderate: 1,
  serious: 2,
  critical: 3,
};

function key(f: CustomFinding): string {
  return `${f.ruleId}\u0000${f.wcag}\u0000${f.selector ?? ""}`;
}

/** Collapse duplicate rule/selector/wcag rows; keep the highest severity. */
export function dedupeFindings(findings: CustomFinding[]): CustomFinding[] {
  const map = new Map<string, CustomFinding>();
  for (const f of findings) {
    const k = key(f);
    const prev = map.get(k);
    if (!prev || SEVERITY_RANK[f.severity] > SEVERITY_RANK[prev.severity]) {
      map.set(k, f);
    }
  }
  return [...map.values()];
}
