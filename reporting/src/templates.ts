import type { ScanReport } from "@global-wcag/shared";
import { actionableIssues, complianceScore } from "@global-wcag/shared";
import { escapeHtml } from "./sanitize.js";

const DISCLAIMER =
  "This report assists WCAG 2.2 evaluation. Automated and assisted checks cannot prove full conformance. " +
  "Complete processes, assisted review, manual verification, and documented exceptions are required before any conformance claim.";

function brandName(): string {
  return escapeHtml(process.env.REPORT_BRAND_NAME?.trim() || "OpenA11y Crawler");
}

function baseStyles(): string {
  return `
    body{font-family:Georgia,"Times New Roman",serif;color:#1a1a1a;margin:0;padding:32px;line-height:1.45;background:#f7f4ef}
    h1,h2,h3{font-family:system-ui,Segoe UI,sans-serif;letter-spacing:-0.02em}
    h1{font-size:28px;margin:0 0 8px}
    .meta{color:#444;font-size:13px;margin-bottom:24px}
    .card{background:#fff;border:1px solid #ddd4c8;border-radius:8px;padding:16px 18px;margin:16px 0}
    .score{font-size:48px;font-weight:700;font-family:system-ui,sans-serif}
    .disclaimer{font-size:12px;color:#555;border-top:1px solid #ddd;padding-top:12px;margin-top:28px}
    table{width:100%;border-collapse:collapse;font-size:12px;font-family:system-ui,sans-serif}
    th,td{border-bottom:1px solid #e7e0d6;text-align:left;padding:8px 6px;vertical-align:top}
    th{font-size:11px;text-transform:uppercase;letter-spacing:0.04em;color:#666}
    .pill{display:inline-block;padding:2px 8px;border-radius:999px;background:#eee;font-size:11px}
    .fail{background:#fde8e8;color:#8a1f1f}
    .warn{background:#fff3cd;color:#6a5200}
  `;
}

export function renderExecutiveHtml(report: ScanReport): string {
  const actionable = actionableIssues(report);
  const fails = actionable.filter((i) => i.status === "fail").length;
  const score = complianceScore(report);
  const byImpact: Record<string, number> = {};
  for (const i of actionable) {
    byImpact[i.impact] = (byImpact[i.impact] ?? 0) + 1;
  }
  const impactRows = Object.entries(byImpact)
    .map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${v}</td></tr>`)
    .join("");

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><title>Executive accessibility report</title>
<style>${baseStyles()}</style></head><body>
  <h1>${brandName()}</h1>
  <p class="meta">Executive summary · Scan ${escapeHtml(report.scanId)}</p>
  <div class="card">
    <div class="score">${score}</div>
    <p>Heuristic health score (not a conformance certificate)</p>
    <p><strong>Target:</strong> ${escapeHtml(report.targetUrl)}</p>
    <p><strong>Completed:</strong> ${escapeHtml(report.completedAt)}</p>
    <p><strong>Actionable findings:</strong> ${actionable.length} · <strong>Fails:</strong> ${fails}</p>
  </div>
  <div class="card">
    <h2>Impact mix</h2>
    <table><thead><tr><th>Impact</th><th>Count</th></tr></thead><tbody>${impactRows || "<tr><td colspan=2>None</td></tr>"}</tbody></table>
  </div>
  <p class="disclaimer">${escapeHtml(DISCLAIMER)}</p>
</body></html>`;
}

export function renderTechnicalHtml(report: ScanReport): string {
  const actionable = actionableIssues(report).slice(0, 200);
  const rows = actionable
    .map((i) => {
      const cls = i.status === "fail" ? "fail" : i.status === "warning" ? "warn" : "";
      return `<tr>
        <td>${escapeHtml(i.wcagCriterion)}</td>
        <td><span class="pill ${cls}">${escapeHtml(i.impact)} / ${escapeHtml(i.status)}</span></td>
        <td>${escapeHtml(i.pageUrl)}</td>
        <td>${escapeHtml(i.selector ?? "")}</td>
        <td>${escapeHtml(i.actualBehavior?.slice(0, 240) ?? "")}</td>
        <td>${escapeHtml(i.recommendedFix?.slice(0, 240) ?? "")}</td>
      </tr>`;
    })
    .join("");

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><title>Technical accessibility report</title>
<style>${baseStyles()}</style></head><body>
  <h1>${brandName()} — Technical report</h1>
  <p class="meta">Scan ${escapeHtml(report.scanId)} · Target ${escapeHtml(report.targetUrl)} · Score ${complianceScore(report)}</p>
  <div class="card">
    <h2>Findings (max 200 shown)</h2>
    <table>
      <thead><tr><th>WCAG</th><th>Impact</th><th>URL</th><th>Selector</th><th>Actual</th><th>Fix</th></tr></thead>
      <tbody>${rows || "<tr><td colspan=6>No actionable findings</td></tr>"}</tbody>
    </table>
  </div>
  <p class="disclaimer">${escapeHtml(report.disclaimer || DISCLAIMER)}</p>
</body></html>`;
}
