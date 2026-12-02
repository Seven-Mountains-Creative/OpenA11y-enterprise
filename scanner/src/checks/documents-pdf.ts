import type { Page } from "playwright";
import { describePdfInventory, isPdfHref, isSameOriginHref } from "./deep-audit-helpers.js";
import type { CustomFinding } from "./types.js";

/**
 * Inventory same-origin PDF links. HTML automation cannot certify PDFs —
 * emit an explicit manual/PDF-tool finding (not a silent skip).
 */
export async function runDocumentsPdfChecks(page: Page): Promise<CustomFinding[]> {
  const pageUrl = page.url();
  const hrefs = await page.evaluate(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    document.querySelectorAll("a[href]").forEach((a, idx) => {
      if (idx > 500) return;
      const href = a.getAttribute("href");
      if (!href) return;
      try {
        const abs = new URL(href, location.href).href;
        if (seen.has(abs)) return;
        seen.add(abs);
        out.push(abs);
      } catch {
        /* ignore */
      }
    });
    return out;
  });

  const pdfUrls = hrefs.filter((h) => isPdfHref(h, pageUrl) && isSameOriginHref(h, pageUrl));
  if (!pdfUrls.length) return [];

  return [
    {
      ruleId: "custom-pdf-links-manual-required",
      wcag: "1.1.1",
      description: describePdfInventory(pdfUrls),
      severity: "moderate",
      issueStatus: "needs_review",
      selector: "a[href$='.pdf'], a[href*='.pdf?']",
      html: pdfUrls[0]?.slice(0, 280),
      reproductionSteps: [
        `Open ${pageUrl}`,
        `Open linked PDF(s) (count: ${pdfUrls.length}) in a dedicated PDF accessibility checker.`,
        "Confirm tags, reading order, alt text, and form fields with AT as needed.",
      ],
    },
  ];
}
