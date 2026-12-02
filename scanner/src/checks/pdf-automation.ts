import { inspectPdfUaBuffer } from "pdf-ua-inspector";
import type { Page } from "playwright";
import {
  analyzePdfByteHeuristics,
  isPdfHref,
  isSameOriginHref,
  summarizePdfAutomation,
} from "./deep-audit-helpers.js";
import type { CustomFinding } from "./types.js";

const MAX_PDFS = 5;
const MAX_BYTES = 8_000_000;

/**
 * Fetch same-origin PDF bytes and run automated structure / extractability checks.
 * INTERNAL_DEEP pack — deeper than inventory-only.
 */
export async function runPdfAutomationChecks(page: Page): Promise<CustomFinding[]> {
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

  const pdfUrls = [
    ...new Set(hrefs.filter((h) => isPdfHref(h, pageUrl) && isSameOriginHref(h, pageUrl))),
  ].slice(0, MAX_PDFS);

  if (!pdfUrls.length) return [];

  const out: CustomFinding[] = [];

  for (const url of pdfUrls) {
    try {
      const res = await page.request.get(url, { timeout: 20_000 });
      if (!res.ok()) {
        out.push({
          ruleId: "custom-pdf-fetch-failed",
          wcag: "1.1.1",
          description: `Could not fetch PDF (${res.status()}): ${url}`,
          severity: "moderate",
          issueStatus: "needs_review",
          html: url.slice(0, 280),
        });
        continue;
      }
      const buf = Buffer.from(await res.body());
      if (buf.byteLength === 0) {
        out.push({
          ruleId: "custom-pdf-empty",
          wcag: "1.1.1",
          description: `PDF response was empty: ${url}`,
          severity: "serious",
          issueStatus: "warning",
          html: url.slice(0, 280),
        });
        continue;
      }
      if (buf.byteLength > MAX_BYTES) {
        out.push({
          ruleId: "custom-pdf-too-large-skipped",
          wcag: "1.1.1",
          description: `PDF larger than ${MAX_BYTES} bytes — skipped deep byte audit: ${url}`,
          severity: "minor",
          issueStatus: "needs_review",
          html: url.slice(0, 280),
        });
        continue;
      }

      const bytes = new Uint8Array(buf);
      const heur = analyzePdfByteHeuristics(bytes);
      let uaReport: ReturnType<typeof inspectPdfUaBuffer> | null = null;
      try {
        uaReport = inspectPdfUaBuffer(bytes);
      } catch {
        uaReport = null;
      }

      const encrypted = heur.encrypted || uaReport?.isEncrypted === true;
      const tagged =
        (heur.hasMarkInfo && heur.hasStructTreeRoot) ||
        (uaReport?.checks.some((c) => c.id === "01-001" && c.passed) === true &&
          uaReport?.checks.some((c) => c.id === "01-002" && c.passed) === true);
      const textLayer = heur.hasTextOperators;
      const extractOk = uaReport?.assistiveExtractAllowed !== false;

      if (!heur.hasPdfHeader) {
        out.push({
          ruleId: "custom-pdf-invalid-header",
          wcag: "1.1.1",
          description: `URL did not look like a PDF (%PDF header missing): ${url}`,
          severity: "moderate",
          issueStatus: "needs_review",
          html: url.slice(0, 280),
        });
        continue;
      }

      if (encrypted) {
        out.push({
          ruleId: "custom-pdf-encrypted",
          wcag: "1.1.1",
          description: `Encrypted PDF detected — AT extractability may be blocked (${url}). ${summarizePdfAutomation({ tagged, textLayer, encrypted, extractOk })}`,
          severity: "serious",
          issueStatus: "warning",
          html: url.slice(0, 280),
          selector: "a[href$='.pdf']",
        });
      }

      if (!tagged) {
        out.push({
          ruleId: "custom-pdf-untagged",
          wcag: "1.3.1",
          description: `PDF appears untagged (missing MarkInfo/StructTreeRoot): ${url}. ${summarizePdfAutomation({ tagged, textLayer, encrypted, extractOk })}`,
          severity: "serious",
          issueStatus: "warning",
          html: url.slice(0, 280),
          selector: "a[href$='.pdf']",
          reproductionSteps: [
            `Open ${pageUrl}`,
            `Download ${url}`,
            "Confirm tagging / structure tree in a PDF accessibility checker.",
          ],
        });
      }

      if (!textLayer) {
        out.push({
          ruleId: "custom-pdf-no-text-layer",
          wcag: "1.1.1",
          description: `No text-showing operators detected — likely image-only / scanned PDF without a text layer: ${url}`,
          severity: "serious",
          issueStatus: "warning",
          html: url.slice(0, 280),
          selector: "a[href$='.pdf']",
        });
      }

      if (uaReport && !uaReport.isPdfUaCandidate && tagged && textLayer) {
        out.push({
          ruleId: "custom-pdf-ua-gaps",
          wcag: "1.3.1",
          description: `PDF structure present but PDF/UA candidate checks incomplete (${uaReport.passedCount}/${uaReport.totalChecks} passed): ${url}`,
          severity: "moderate",
          issueStatus: "needs_review",
          html: url.slice(0, 280),
        });
      }

      // Always emit a compact automation summary for the pipeline inventory
      out.push({
        ruleId: "custom-pdf-automated-triage",
        wcag: "1.1.1",
        description: `Automated PDF triage for ${url}: ${summarizePdfAutomation({ tagged, textLayer, encrypted, extractOk })}${
          uaReport ? ` PDF/UA-ish checks ${uaReport.passedCount}/${uaReport.totalChecks}.` : ""
        }`,
        severity: "minor",
        issueStatus: "needs_review",
        html: url.slice(0, 280),
        selector: "a[href$='.pdf']",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      out.push({
        ruleId: "custom-pdf-automation-error",
        wcag: "1.1.1",
        description: `PDF automation error for ${url}: ${msg.slice(0, 200)}`,
        severity: "moderate",
        issueStatus: "needs_review",
        html: url.slice(0, 280),
      });
    }
  }

  return out;
}
