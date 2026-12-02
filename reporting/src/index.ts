export { escapeHtml, sanitizePlainText } from "./sanitize.js";
export {
  createReportStorageFromEnv,
  LocalReportStorage,
  S3ReportStorage,
  type ReportStorage,
} from "./storage.js";
export {
  createEmailAdapterFromEnv,
  ConsoleEmailAdapter,
  SmtpEmailAdapter,
  SCAN_EMAIL_DISCLAIMER,
  type EmailAdapter,
  type SendEmailInput,
} from "./email.js";
export { renderExecutiveHtml, renderTechnicalHtml } from "./templates.js";
export {
  REPORT_THEME,
  reportBrandLabel,
  reportOrgLabel,
  reportDocumentCss,
} from "./brand-theme.js";
export {
  scanCompleteEmailHtml,
  scanCompleteEmailSubject,
  scanCompleteEmailText,
} from "./email-templates.js";
export { htmlToPdf } from "./pdf.js";
export {
  deliverScanReports,
  ensureStoredPdf,
  reportPdfKey,
  type DeliveryResult,
  type ReportKind,
} from "./deliver.js";
export {
  findMonorepoRoot,
  resolveLocalReportStorageRoot,
  legacyLocalReportStorageRoots,
} from "./paths.js";
