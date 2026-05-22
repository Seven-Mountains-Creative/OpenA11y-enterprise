import type { Page } from "playwright";
import type { CustomFinding } from "./types.js";

/** Frames, iframes, embedded objects. */
export async function runFrameEmbedChecks(page: Page): Promise<CustomFinding[]> {
  return page.evaluate(() => {
    const out: CustomFinding[] = [];
    document.querySelectorAll("iframe").forEach((frame, idx) => {
      if (idx > 50) return;
      const t = frame.getAttribute("title");
      if (!t || !t.trim()) {
        out.push({
          ruleId: "custom-iframe-title",
          wcag: "4.1.2",
          description: "`<iframe>` missing non-empty `title`.",
          severity: "moderate",
          selector: "iframe",
          html: frame.outerHTML.slice(0, 300),
        });
      }
    });

    document.querySelectorAll("frame").forEach((frame, idx) => {
      if (idx > 30) return;
      const t = frame.getAttribute("title");
      if (!t || !t.trim()) {
        out.push({
          ruleId: "custom-frame-title",
          wcag: "4.1.2",
          description: "`<frame>` missing non-empty `title` (legacy frameset).",
          severity: "moderate",
          selector: "frame",
          html: frame.outerHTML.slice(0, 240),
        });
      }
    });

    document.querySelectorAll("object, embed").forEach((el, idx) => {
      if (idx > 40) return;
      const title = el.getAttribute("title");
      const aria = el.getAttribute("aria-label") || el.getAttribute("aria-labelledby");
      if (!title?.trim() && !aria?.trim()) {
        out.push({
          ruleId: "custom-object-embed-name",
          wcag: "4.1.2",
          description: `\`<${el.tagName.toLowerCase()}>\` without \`title\` or ARIA name — ensure embedded content is identifiable.`,
          severity: "minor",
          selector: el.tagName.toLowerCase(),
          html: el.outerHTML.slice(0, 260),
        });
      }
    });

    return out;
  });
}
