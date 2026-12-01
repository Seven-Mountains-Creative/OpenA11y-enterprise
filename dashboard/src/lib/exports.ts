import type { ScanReport } from "@global-wcag/shared";
import { actionableIssues, complianceScore } from "@global-wcag/shared";
import { jsPDF } from "jspdf";

export { actionableIssues, complianceScore };

export function issuesToCsv(report: ScanReport): string {
  const header = [
    "issueId",
    "pageUrl",
    "wcagCriterion",
    "level",
    "impact",
    "status",
    "selector",
    "source",
    "humanReviewRequired",
    "autoFixAvailable",
    "recommendedFix",
  ];
  const rows = report.issues.map((i) =>
    [
      i.id,
      i.pageUrl,
      i.wcagCriterion,
      i.level,
      i.impact,
      i.status,
      (i.selector ?? "").replaceAll('"', "'"),
      i.source,
      i.humanReviewRequired,
      i.autoFixAvailable,
      `"${(i.recommendedFix ?? "").replaceAll('"', "'")}"`,
    ].join(",")
  );
  return [header.join(","), ...rows].join("\n");
}

export function downloadText(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadJson(filename: string, data: unknown): void {
  downloadText(filename, JSON.stringify(data, null, 2), "application/json");
}

export function developerPdfSummary(report: ScanReport): void {
  const doc = new jsPDF();
  doc.setFontSize(14);
  doc.text("Developer accessibility scan summary", 14, 18);
  doc.setFontSize(10);
  doc.text(`Scan ID: ${report.scanId}`, 14, 28);
  doc.text(`Target: ${report.targetUrl}`, 14, 34);
  doc.text(`Issues: ${report.issues.length}`, 14, 40);
  doc.text(`Completed: ${report.completedAt}`, 14, 46);
  let y = 56;
  doc.text("Top findings:", 14, y);
  y += 6;
  for (const issue of report.issues.slice(0, 25)) {
    const line = `${issue.wcagCriterion} [${issue.impact}] ${issue.actualBehavior.slice(0, 90)}`;
    doc.text(line, 14, y);
    y += 6;
    if (y > 280) {
      doc.addPage();
      y = 20;
    }
  }
  doc.save(`wcag-developer-${report.scanId}.pdf`);
}

