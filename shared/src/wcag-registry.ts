import raw from "./wcag22-raw.json" with { type: "json" };
import { uxFocusFor } from "./wcag-ux-focus.js";
import type {
  AutomationLevel,
  AutoFixEligibility,
  Principle,
  RiskLevel,
  TechnologyConcerns,
  WcagLevel,
  WcagRuleDefinition,
} from "./types.js";

interface RawCriterion {
  id: string;
  level: WcagLevel;
  principle: Principle;
  guideline: string;
  name: string;
  automation: AutomationLevel;
  summary: string;
  isNew?: boolean;
}

const BASE_EVIDENCE = [
  "URL and viewport recording",
  "DOM selector and HTML snippet",
  "Screenshot or screen recording",
  "Assistive technology or accessibility tree notes",
  "User flow / process map when applicable",
] as const;

const DEFAULT_TEST =
  "Run accessibility-supported checks: automated (axe and in-house rules), assisted (rendered DOM, contrast, reflow, keyboard path), and manual/UX verification per W3C Understanding WCAG 2.2 and documented evidence for the claimed level.";

function defaultConcerns(id: string): TechnologyConcerns {
  const c: TechnologyConcerns = {
    html: ["Semantics and native roles"],
    css: ["Visibility, motion, layout"],
    javascript: ["Dynamic updates, focus management, custom controls"],
    content: ["Author intent and equivalence"],
  };
  if (id.startsWith("4.1")) {
    c.aria = ["Roles, states, properties, live regions"];
  } else if (id.startsWith("2.4") || id.startsWith("2.1")) {
    c.aria = ["Focus management, landmarks, keyboard patterns"];
  } else if (id.startsWith("1.4") || id.startsWith("1.1")) {
    c.css = ["Color, contrast, text presentation, images"];
  }
  return c;
}

function autoFixFor(
  id: string,
  automation: AutomationLevel
): { eligibility: AutoFixEligibility; fixes: string[] } {
  const none: AutoFixEligibility = "none";
  const semi: AutoFixEligibility = "semi_safe_context_required";
  const safe: AutoFixEligibility = "safe_with_verification";

  const map: Record<string, { eligibility: AutoFixEligibility; fixes: string[] }> = {
    "3.1.1": {
      eligibility: semi,
      fixes: ["Add or correct `lang` on `<html>` when language is unambiguous."],
    },
    "2.4.1": {
      eligibility: semi,
      fixes: [
        "Insert skip link to main landmark when page structure is stable and target exists.",
      ],
    },
    "2.4.7": {
      eligibility: semi,
      fixes: [
        "Restore visible `:focus-visible` outline when author CSS removes it and contrast is safe.",
      ],
    },
    "2.3.3": {
      eligibility: semi,
      fixes: [
        "Add `@media (prefers-reduced-motion: reduce)` guard for non-essential motion tied to interaction.",
      ],
    },
    "1.1.1": {
      eligibility: semi,
      fixes: [
        "Empty `alt` for confidently decorative images only; never invent meaningful alt automatically.",
      ],
    },
    "3.3.2": {
      eligibility: semi,
      fixes: [
        "Associate `<label>` or `aria-labelledby` when unambiguous visible text exists nearby.",
      ],
    },
    "4.1.2": {
      eligibility: semi,
      fixes: [
        "Wire `aria-describedby` to visible helper/error text when relationship is provable.",
      ],
    },
    "1.3.5": {
      eligibility: semi,
      fixes: ["Add `autocomplete` tokens for known personal data fields per HTML taxonomy."],
    },
  };

  if (map[id]) return map[id];
  if (automation === "automatic") {
    return {
      eligibility: safe,
      fixes: [
        "Tooling may suggest patches; human must confirm against design and content intent.",
      ],
    };
  }
  return { eligibility: none, fixes: ["No safe auto-fix; remediation requires human judgment."] };
}

function riskFor(id: string, level: WcagLevel): RiskLevel {
  if (level === "removed") return "low";
  if (id.startsWith("2.3") || id === "1.4.2") return "critical";
  if (id.startsWith("2.1") || id.startsWith("3.3") || id === "4.1.2") return "high";
  if (level === "AAA") return "medium";
  return "medium";
}

function buildRule(row: RawCriterion): WcagRuleDefinition {
  const { eligibility, fixes } = autoFixFor(row.id, row.automation);

  return {
    id: row.id,
    name: row.name,
    level: row.level,
    principle: row.principle,
    guideline: row.guideline,
    officialSummary: row.summary,
    testMethod: DEFAULT_TEST,
    automationLevel: row.automation,
    requiredEvidence: [...BASE_EVIDENCE],
    failureExamples: [
      "Representative failure documented in Techniques for WCAG 2.2 Common Failures where applicable.",
      "Site-specific reproduction captured in scanner evidence bundle.",
    ],
    suggestedFixes: fixes,
    autoFixEligibility: eligibility,
    riskLevel: riskFor(row.id, row.level),
    concerns: defaultConcerns(row.id),
    isWcag22New: row.isNew === true,
    humanJudgmentRequired: row.level !== "removed",
    uxEvaluationFocus: uxFocusFor(row.id, row.principle),
  };
}

export const WCAG22_RULES: WcagRuleDefinition[] = (raw as RawCriterion[]).map(buildRule);

export function getRuleById(id: string): WcagRuleDefinition | undefined {
  return WCAG22_RULES.find((r) => r.id === id);
}

export const DEFAULT_CONFORMANCE_TARGET: "AA" = "AA";
