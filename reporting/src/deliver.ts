import type { ScanReport } from "@global-wcag/shared";
import { createEmailAdapterFromEnv, SCAN_EMAIL_DISCLAIMER, type EmailAdapter } from "./email.js";
import { htmlToPdf } from "./pdf.js";
import { sanitizePlainText } from "./sanitize.js";
import { createReportStorageFromEnv, type ReportStorage } from "./storage.js";
import { renderExecutiveHtml, renderTechnicalHtml } from "./templates.js";

export type ReportKind = "executive" | "technical";

export interface DeliveryResult {
  executiveKey: string;
  technicalKey: string;
  emailStatus: "sent" | "skipped" | "failed";
  emailMessageId?: string;
  emailError?: string;
}

export interface DeliverReportsInput {
  scanJobId: string;
  report: ScanReport;
  recipientEmail?: string | null;
  /** Skip if already delivered (idempotency). */
  alreadyComplete?: boolean;
  storage?: ReportStorage;
  email?: EmailAdapter;
}

/**
 * Generate executive + technical PDFs, store privately, optionally email requester.
 * Safe to retry: overwrites same storage keys; caller should gate on delivery status.
 */
export async function deliverScanReports(input: DeliverReportsInput): Promise<DeliveryResult> {
  if (input.alreadyComplete) {
    throw new Error("Delivery already marked complete — skip regenerate unless forced");
  }

  const storage = input.storage ?? createReportStorageFromEnv();
  const email = input.email ?? createEmailAdapterFromEnv();

  const executiveHtml = renderExecutiveHtml(input.report);
  const technicalHtml = renderTechnicalHtml(input.report);
  const [executivePdf, technicalPdf] = await Promise.all([
    htmlToPdf(executiveHtml),
    htmlToPdf(technicalHtml),
  ]);

  const executiveKey = `scans/${input.scanJobId}/executive.pdf`;
  const technicalKey = `scans/${input.scanJobId}/technical.pdf`;
  await storage.put(executiveKey, executivePdf, "application/pdf");
  await storage.put(technicalKey, technicalPdf, "application/pdf");

  let emailStatus: DeliveryResult["emailStatus"] = "skipped";
  let emailMessageId: string | undefined;
  let emailError: string | undefined;

  if (input.recipientEmail?.includes("@")) {
    try {
      const host = (() => {
        try {
          return new URL(input.report.targetUrl).hostname;
        } catch {
          return "site";
        }
      })();
      const subject = `Accessibility scan complete — ${sanitizePlainText(host, 80)}`;
      const text = [
        `Your OpenA11y scan finished.`,
        ``,
        `Target: ${input.report.targetUrl}`,
        `Scan ID: ${input.report.scanId}`,
        `Job ID: ${input.scanJobId}`,
        `Issues: ${input.report.issues.length}`,
        ``,
        SCAN_EMAIL_DISCLAIMER,
        ``,
        `Executive and technical PDF reports are attached.`,
      ].join("\n");

      const result = await email.send({
        to: input.recipientEmail,
        subject,
        text,
        html: `<p>Your OpenA11y scan finished for <strong>${sanitizePlainText(input.report.targetUrl, 300)}</strong>.</p>
<p>${SCAN_EMAIL_DISCLAIMER}</p>
<p>PDF reports are attached.</p>`,
        attachments: [
          { filename: `executive-${input.scanJobId}.pdf`, content: executivePdf, contentType: "application/pdf" },
          { filename: `technical-${input.scanJobId}.pdf`, content: technicalPdf, contentType: "application/pdf" },
        ],
      });
      emailMessageId = result.messageId;
      emailStatus = result.skipped ? "skipped" : "sent";
    } catch (e) {
      emailStatus = "failed";
      emailError = e instanceof Error ? e.message : String(e);
    }
  }

  return { executiveKey, technicalKey, emailStatus, emailMessageId, emailError };
}
