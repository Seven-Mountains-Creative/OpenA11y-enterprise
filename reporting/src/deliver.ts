import type { ScanReport } from "@global-wcag/shared";
import { createEmailAdapterFromEnv, type EmailAdapter } from "./email.js";
import {
  scanCompleteEmailHtml,
  scanCompleteEmailSubject,
  scanCompleteEmailText,
} from "./email-templates.js";
import { htmlToPdf } from "./pdf.js";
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

export function reportPdfKey(scanJobId: string, kind: ReportKind): string {
  return `scans/${scanJobId}/${kind}.pdf`;
}

/**
 * Ensure a PDF exists in shared storage; regenerate from current HTML templates when
 * missing or when `force` is set (download routes force so template/design updates apply).
 */
export async function ensureStoredPdf(input: {
  scanJobId: string;
  kind: ReportKind;
  report: ScanReport;
  storage?: ReportStorage;
  /** When true, overwrite existing PDF with freshly rendered templates. */
  force?: boolean;
}): Promise<{ key: string; buffer: Buffer; regenerated: boolean }> {
  const storage = input.storage ?? createReportStorageFromEnv();
  const key = reportPdfKey(input.scanJobId, input.kind);
  if (!input.force && (await storage.exists(key))) {
    return { key, buffer: await storage.get(key), regenerated: false };
  }

  const html =
    input.kind === "executive"
      ? renderExecutiveHtml(input.report)
      : renderTechnicalHtml(input.report);
  const buffer = await htmlToPdf(html);
  await storage.put(key, buffer, "application/pdf");
  return { key, buffer, regenerated: true };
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

  const executiveKey = reportPdfKey(input.scanJobId, "executive");
  const technicalKey = reportPdfKey(input.scanJobId, "technical");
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
      const result = await email.send({
        to: input.recipientEmail,
        subject: scanCompleteEmailSubject(host),
        text: scanCompleteEmailText({
          targetUrl: input.report.targetUrl,
          scanId: input.report.scanId,
          scanJobId: input.scanJobId,
          issueCount: input.report.issues.length,
        }),
        html: scanCompleteEmailHtml({
          targetUrl: input.report.targetUrl,
          scanId: input.report.scanId,
          issueCount: input.report.issues.length,
        }),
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
