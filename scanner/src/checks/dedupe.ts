import type { CustomFinding } from "./types.js";
import { normalizeEngineRuleId } from "./deep-audit-helpers.js";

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
  return crossEngineDedupe([...map.values()]);
}

/**
 * Prefer a single engine row when axe / Lighthouse / IBM / Alfa / HTMLCS /
 * interaction-axe flag the same normalized rule + selector (or WCAG SC + selector).
 * Preference: lighthouse/axe-shaped > alfa > htmlcs > ibm > interaction-axe.
 */
export function crossEngineDedupe(findings: CustomFinding[]): CustomFinding[] {
  const enginePref = (ruleId: string): number => {
    const id = ruleId.toLowerCase();
    if (id.startsWith("custom-interaction-axe-") || id.startsWith("custom-mobile-axe-")) return 1;
    if (id.startsWith("ibm-")) return 2;
    if (id.startsWith("htmlcs-")) return 3;
    if (id.startsWith("alfa-")) return 4;
    if (id.startsWith("lighthouse-")) return 5;
    if (id.startsWith("custom-")) return 6;
    return 7;
  };

  const map = new Map<string, CustomFinding>();
  for (const f of findings) {
    const norm = normalizeEngineRuleId(f.ruleId);
    // Only cross-dedupe engine-like ids that share a selector
    if (!f.selector || !norm) {
      const k = `unique:${key(f)}`;
      const prev = map.get(k);
      if (!prev || SEVERITY_RANK[f.severity] > SEVERITY_RANK[prev.severity]) map.set(k, f);
      continue;
    }
    const isEngineish =
      /^(lighthouse-|ibm-|alfa-|htmlcs-|qualweb-|custom-interaction-axe-|custom-mobile-axe-)/i.test(
        f.ruleId
      );
    if (!isEngineish) {
      const k = `unique:${key(f)}`;
      const prev = map.get(k);
      if (!prev || SEVERITY_RANK[f.severity] > SEVERITY_RANK[prev.severity]) map.set(k, f);
      continue;
    }
    // Loose dedupe: normalized rule + selector; also WCAG SC + selector when SC is specific
    // (skip catch-all 4.1.2 so distinct engines do not wipe each other).
    const kRule = `xeng:${norm}\u0000${f.selector.slice(0, 160)}`;
    const kSc =
      f.wcag && f.wcag !== "4.1.2"
        ? `xeng-sc:${f.wcag}\u0000${f.selector.slice(0, 160)}`
        : null;
    const prevRule = map.get(kRule);
    const prevSc = kSc ? map.get(kSc) : undefined;
    const prev = prevRule || prevSc;
    if (!prev) {
      map.set(kRule, f);
      if (kSc) map.set(kSc, f);
      continue;
    }
    const pref = enginePref(f.ruleId) - enginePref(prev.ruleId);
    if (pref > 0 || (pref === 0 && SEVERITY_RANK[f.severity] > SEVERITY_RANK[prev.severity])) {
      map.set(kRule, f);
      if (kSc) map.set(kSc, f);
    }
  }
  // Collapse map values (rule + sc keys may alias the same finding)
  const uniq = new Map<string, CustomFinding>();
  for (const f of map.values()) {
    const k = key(f);
    const prev = uniq.get(k);
    if (!prev || SEVERITY_RANK[f.severity] > SEVERITY_RANK[prev.severity]) uniq.set(k, f);
  }
  return [...uniq.values()];
}
