import { createRequire } from "node:module";
import path from "node:path";
import type { Page } from "playwright";
import { htmlcsCodeToWcag, htmlcsTypeToSeverity } from "./deep-audit-helpers.js";
import type { CustomFinding } from "./types.js";

const MAX_FINDINGS = 100;
const require = createRequire(import.meta.url);

type HtmlcsMessage = {
  type?: number;
  code?: string;
  msg?: string;
  element?: { tagName?: string; outerHTML?: string; id?: string; className?: string };
};

/**
 * HTML_CodeSniffer (Squiz / pa11y engine) — INTERNAL_DEEP only.
 * Injects the browser build into the live Playwright page (no re-navigation).
 */
export async function runHtmlCodeSnifferChecks(page: Page): Promise<CustomFinding[]> {
  try {
    const entry = require.resolve("html_codesniffer");
    const pkgDir = path.dirname(entry);
    const scriptPath = path.join(pkgDir, "build", "HTMLCS.js");

    await page.addScriptTag({ path: scriptPath });

    const raw = await page.evaluate(async () => {
      const HTMLCS = (window as unknown as {
        HTMLCS?: {
          ERROR: number;
          WARNING: number;
          process: (
            standard: string,
            content: Document,
            ok: () => void,
            fail?: (err: Error) => void
          ) => void;
          getMessages: () => HtmlcsMessage[];
        };
      }).HTMLCS;

      if (!HTMLCS) {
        throw new Error("HTMLCS global missing after script inject");
      }

      await new Promise<void>((resolve, reject) => {
        try {
          HTMLCS.process(
            "WCAG2AA",
            document,
            () => resolve(),
            (err) => reject(err || new Error("HTMLCS standard load failed"))
          );
        } catch (e) {
          reject(e);
        }
      });

      return HTMLCS.getMessages()
        .filter((m) => m.type === HTMLCS.ERROR || m.type === HTMLCS.WARNING)
        .slice(0, 120)
        .map((m) => {
          const el = m.element;
          let selector: string | undefined;
          let html: string | undefined;
          try {
            if (el && typeof el.tagName === "string") {
              const tag = el.tagName.toLowerCase();
              const id = el.id ? `#${CSS.escape(el.id)}` : "";
              const cls =
                typeof el.className === "string" && el.className.trim()
                  ? `.${el.className
                      .trim()
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((c) => CSS.escape(c))
                      .join(".")}`
                  : "";
              selector = `${tag}${id}${cls}`.slice(0, 240);
              html = typeof el.outerHTML === "string" ? el.outerHTML.slice(0, 320) : undefined;
            }
          } catch {
            /* ignore selector build */
          }
          return {
            type: m.type ?? 0,
            code: String(m.code || "unknown"),
            msg: String(m.msg || m.code || "HTMLCS issue"),
            selector,
            html,
          };
        });
    });

    const out: CustomFinding[] = [];
    const seen = new Set<string>();
    for (const row of raw) {
      if (out.length >= MAX_FINDINGS) break;
      const ruleCore = row.code.replace(/^WCAG2AA\./, "").replace(/\./g, "-");
      const ruleId = `htmlcs-${ruleCore}`.slice(0, 160);
      const key = `${ruleId}\u0000${row.selector ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const mapped = htmlcsTypeToSeverity(row.type);
      out.push({
        ruleId,
        wcag: htmlcsCodeToWcag(row.code),
        description: `HTML_CodeSniffer (${row.type === 1 ? "error" : "warning"}): ${row.msg.slice(0, 220)}`,
        severity: mapped.severity,
        issueStatus: mapped.issueStatus,
        selector: row.selector,
        html: row.html,
        reproductionSteps: [
          `Open ${page.url()}`,
          `Review HTML_CodeSniffer rule \`${row.code}\`.`,
        ],
      });
    }
    return out;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return [
      {
        ruleId: "htmlcs-runtime-error",
        wcag: "4.1.2",
        description: `HTML_CodeSniffer engine failed to run: ${msg.slice(0, 240)}`,
        severity: "moderate",
        issueStatus: "warning",
      },
    ];
  }
}
