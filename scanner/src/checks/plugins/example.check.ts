import { defineCheck } from "../types.js";

/**
 * Copy this file to `my-feature.check.ts`, implement `run`, then either:
 * - Run `npm run sync-plugins -w scanner` (auto-updates `plugins/index.ts`), or
 * - Add `import myFeature from "./my-feature.check.js"` to `plugins/index.ts`.
 *
 * Set `enabled: false` until your check is ready to run in production scans.
 */
export default defineCheck({
  id: "example-stub",
  name: "Example plugin (disabled)",
  wcagCriteria: ["best-practice"],
  tags: ["example"],
  enabled: false,
  async run(page) {
    return page.evaluate(() => {
      const out: Array<{
        ruleId: string;
        wcag: string;
        description: string;
        severity: "minor";
      }> = [];
      // Return [] in production checks. Example shape:
      // out.push({
      //   ruleId: "community-my-rule",
      //   wcag: "2.4.4",
      //   description: "Describe what might be wrong.",
      //   severity: "moderate",
      //   selector: "a.example",
      // });
      return out;
    });
  },
});
