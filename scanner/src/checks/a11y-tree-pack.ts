import type { Page } from "playwright";
import {
  analyzeA11yTreeNode,
  parseAriaSnapshotYaml,
  type A11yTreeNode,
} from "./deep-audit-helpers.js";
import type { CustomFinding } from "./types.js";

const MAX_FINDINGS = 60;

/**
 * Screen-reader oriented pack: dump Playwright `page.ariaSnapshot()` and flag
 * unnamed interactive controls / empty heading names in the a11y tree.
 */
export async function runA11yTreePack(page: Page): Promise<CustomFinding[]> {
  try {
    const yaml = await page.ariaSnapshot();
    if (!yaml || !String(yaml).trim()) {
      return [
        {
          ruleId: "a11y-tree-empty",
          wcag: "4.1.2",
          description:
            "Playwright ariaSnapshot returned empty — page may not expose an accessibility tree yet.",
          severity: "moderate",
          issueStatus: "needs_review",
        },
      ];
    }

    const roots = parseAriaSnapshotYaml(String(yaml));
    const flat: A11yTreeNode[] = [];
    const walk = (n: A11yTreeNode, depth: number) => {
      if (flat.length >= 400) return;
      flat.push({ ...n, depth, children: undefined });
      for (const c of n.children || []) walk(c, depth + 1);
    };
    for (const r of roots) walk(r, 0);

    const out: CustomFinding[] = [];

    for (const node of flat) {
      if (out.length >= MAX_FINDINGS) break;
      const flags = analyzeA11yTreeNode(node);
      for (const flag of flags) {
        if (out.length >= MAX_FINDINGS) break;
        out.push({
          ruleId: flag.ruleId,
          wcag: flag.wcag,
          description: flag.description,
          severity: flag.severity,
          issueStatus: flag.issueStatus,
          selector: node.role ? `[role='${node.role}']` : undefined,
          html: node.name ? `name="${node.name.slice(0, 120)}"` : undefined,
          reproductionSteps: [
            `Open ${page.url()}`,
            "Inspect Playwright ariaSnapshot / DevTools Accessibility pane.",
            `Review role \`${node.role ?? "?"}\` at depth ${node.depth}.`,
          ],
        });
      }
    }

    const headings = flat.filter((n) => n.role === "heading");
    if (headings.length === 0 && flat.length > 8) {
      out.push({
        ruleId: "a11y-tree-heading-outline-missing",
        wcag: "1.3.1",
        description:
          "Accessibility tree exposes no heading roles on a non-trivial page — screen reader outline/rotor may be empty.",
        severity: "serious",
        issueStatus: "warning",
      });
    } else if (headings.length > 0) {
      const outline = headings
        .slice(0, 40)
        .map((h) => `h${h.level ?? "?"}: ${(h.name || "(empty)").slice(0, 80)}`)
        .join(" | ");
      const emptyHeadings = headings.filter((h) => !(h.name || "").trim());
      if (emptyHeadings.length > 0) {
        out.push({
          ruleId: "a11y-tree-heading-empty-name",
          wcag: "1.3.1",
          description: `Accessibility tree has ${emptyHeadings.length} heading(s) with empty accessible name. Outline sample: ${outline.slice(0, 280)}`,
          severity: "serious",
          issueStatus: "warning",
        });
      }
    }

    return out;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return [
      {
        ruleId: "a11y-tree-runtime-error",
        wcag: "4.1.2",
        description: `Accessibility tree pack failed: ${msg.slice(0, 240)}`,
        severity: "moderate",
        issueStatus: "warning",
      },
    ];
  }
}
