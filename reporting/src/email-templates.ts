import {
  BRAND_COLORS,
  ORG_BRAND,
  PRODUCT_BRAND,
  resolveReportBrandName,
  resolveReportOrgName,
} from "@global-wcag/shared";
import { SCAN_EMAIL_DISCLAIMER } from "./email.js";
import { sanitizePlainText } from "./sanitize.js";

export function scanCompleteEmailSubject(hostname: string): string {
  const org = resolveReportOrgName();
  return `${org} accessibility scan complete — ${sanitizePlainText(hostname, 80)}`;
}

export function scanCompleteEmailText(input: {
  targetUrl: string;
  scanId: string;
  scanJobId: string;
  issueCount: number;
}): string {
  const org = resolveReportOrgName();
  const product = resolveReportBrandName();
  return [
    `${org} — ${product}`,
    ``,
    `Your accessibility scan finished.`,
    ``,
    `Target: ${input.targetUrl}`,
    `Scan ID: ${input.scanId}`,
    `Job ID: ${input.scanJobId}`,
    `Issues: ${input.issueCount}`,
    ``,
    SCAN_EMAIL_DISCLAIMER,
    ``,
    `Executive and technical PDF reports are attached.`,
  ].join("\n");
}

/**
 * Branded HTML email — table layout + inline CSS for client compatibility.
 * Logo: linked absolute URL when REPORT_PUBLIC_BASE_URL is set; otherwise text wordmark.
 */
export function scanCompleteEmailHtml(input: {
  targetUrl: string;
  scanId: string;
  issueCount: number;
}): string {
  const org = resolveReportOrgName();
  const product = resolveReportBrandName();
  const green = BRAND_COLORS.green;
  const purple = BRAND_COLORS.purple;
  const paper = BRAND_COLORS.paper;
  const ink = BRAND_COLORS.ink;
  const muted = BRAND_COLORS.muted;
  const base = process.env.REPORT_PUBLIC_BASE_URL?.replace(/\/$/, "") ?? "";
  const logoUrl = base ? `${base}/brand/seven-mountains-wordmark-white.webp` : "";
  const safeUrl = sanitizePlainText(input.targetUrl, 300);
  const logoBlock = logoUrl
    ? `<img src="${logoUrl}" alt="${org}" width="180" style="display:block;max-width:180px;height:auto;margin:0 0 16px;"/>`
    : `<p style="margin:0 0 8px;font-family:Arial Narrow,Arial,sans-serif;font-size:18px;letter-spacing:0.12em;text-transform:uppercase;color:#ffffff;">${org}</p>`;

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width"/>
<title>${org} scan complete</title></head>
<body style="margin:0;padding:0;background:${paper};color:${ink};font-family:DM Sans,Segoe UI,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${paper};padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #c5d4ce;">
        <tr><td style="background:${BRAND_COLORS.black};padding:20px 24px;">
          ${logoBlock}
          <p style="margin:0;font-family:Arial Narrow,Arial,sans-serif;font-size:13px;letter-spacing:0.1em;text-transform:uppercase;color:${purple};">${product}</p>
        </td></tr>
        <tr><td style="padding:24px;">
          <h1 style="margin:0 0 12px;font-family:Arial Narrow,Arial,sans-serif;font-size:22px;color:${green};">Scan complete</h1>
          <p style="margin:0 0 12px;font-size:15px;line-height:1.5;">Your accessibility scan finished for <strong style="color:${ink};">${safeUrl}</strong>.</p>
          <p style="margin:0 0 8px;font-size:13px;color:${muted};">Scan ID: ${sanitizePlainText(input.scanId, 80)}</p>
          <p style="margin:0 0 16px;font-size:13px;color:${muted};">Issues recorded: ${input.issueCount}</p>
          <p style="margin:0 0 16px;padding:12px 14px;background:#d8e8dc;border-left:4px solid ${purple};border-radius:8px;font-size:13px;line-height:1.45;color:${muted};">${SCAN_EMAIL_DISCLAIMER}</p>
          <p style="margin:0;font-size:14px;">Executive and technical PDF reports are attached.</p>
        </td></tr>
        <tr><td style="padding:14px 24px;background:#f0f4f1;border-top:1px solid #c5d4ce;">
          <p style="margin:0;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:${muted};">${ORG_BRAND.name} · ${PRODUCT_BRAND.short}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}
