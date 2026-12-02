import type { ScanIssue, ScanReport } from "@global-wcag/shared";
import { actionableIssues, complianceScore, getRuleById } from "@global-wcag/shared";
import {
  reportBrandLabel,
  reportDocumentCss,
  reportFooterHtml,
  reportHeaderHtml,
} from "./brand-theme.js";
import { escapeHtml } from "./sanitize.js";

const DISCLAIMER =
  "This report assists WCAG 2.2 evaluation. Automated and assisted checks cannot prove full conformance. " +
  "Complete processes, assisted review, manual verification, and documented exceptions are required before any conformance claim. " +
  "Do not treat findings as lawsuit probabilities or legal conclusions.";

const IMPACT_ORDER = ["critical", "serious", "moderate", "minor"] as const;

function impactPlain(impact: string): string {
  switch (impact) {
    case "critical":
      return "Blocks many visitors";
    case "serious":
      return "Hard for many visitors";
    case "moderate":
      return "Gets in the way";
    case "minor":
      return "Small friction";
    default:
      return impact;
  }
}

function visitorLine(issue: ScanIssue): string {
  const rule = getRuleById(issue.wcagCriterion);
  if (rule?.uxEvaluationFocus?.[0]) return rule.uxEvaluationFocus[0];
  if (rule?.officialSummary) return rule.officialSummary;
  const b = (issue.actualBehavior ?? "").trim();
  if (b) return b.length > 200 ? `${b.slice(0, 197)}…` : b;
  return `Visitors may hit barriers related to WCAG ${issue.wcagCriterion}.`;
}

function countByImpact(issues: ScanIssue[]): Record<string, number> {
  const out: Record<string, number> = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  for (const i of issues) {
    const k = IMPACT_ORDER.includes(i.impact as (typeof IMPACT_ORDER)[number]) ? i.impact : "moderate";
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

function topBarriers(issues: ScanIssue[], limit = 8): Array<{
  impact: string;
  criterion: string;
  name: string;
  count: number;
  visitor: string;
}> {
  const map = new Map<
    string,
    { impact: string; criterion: string; name: string; count: number; visitor: string; rank: number }
  >();
  const rank = (impact: string) => {
    const i = IMPACT_ORDER.indexOf(impact as (typeof IMPACT_ORDER)[number]);
    return i >= 0 ? i : 9;
  };
  for (const issue of issues) {
    const key = `${issue.wcagCriterion}|${issue.axeRuleId ?? issue.customRuleId ?? issue.source}`;
    const rule = getRuleById(issue.wcagCriterion);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        impact: issue.impact,
        criterion: issue.wcagCriterion,
        name: rule?.name ?? issue.axeRuleId ?? issue.wcagCriterion,
        count: 1,
        visitor: visitorLine(issue),
        rank: rank(issue.impact),
      });
    } else {
      existing.count += 1;
      if (rank(issue.impact) < existing.rank) {
        existing.impact = issue.impact;
        existing.rank = rank(issue.impact);
        existing.visitor = visitorLine(issue);
      }
    }
  }
  return [...map.values()]
    .sort((a, b) => a.rank - b.rank || b.count - a.count)
    .slice(0, limit)
    .map(({ rank: _r, ...rest }) => rest);
}

function evidenceShots(issues: ScanIssue[], limit = 10): ScanIssue[] {
  return issues
    .filter((i) => typeof i.screenshotBase64 === "string" && i.screenshotBase64.length > 32)
    .sort((a, b) => {
      const ra = IMPACT_ORDER.indexOf(a.impact as (typeof IMPACT_ORDER)[number]);
      const rb = IMPACT_ORDER.indexOf(b.impact as (typeof IMPACT_ORDER)[number]);
      return (ra < 0 ? 9 : ra) - (rb < 0 ? 9 : rb);
    })
    .slice(0, limit);
}

function impactClass(impact: string): string {
  if (impact === "critical") return "c";
  if (impact === "serious") return "s";
  if (impact === "moderate") return "m";
  return "n";
}

/** Sales-oriented executive PDF — sleek 7MM theme, screenshot-led proof. */
export function renderExecutiveHtml(report: ScanReport): string {
  const actionable = actionableIssues(report).filter((i) => i.status === "fail" || i.status === "warning");
  const score = complianceScore(report);
  const byImpact = countByImpact(actionable);
  const barriers = topBarriers(actionable, 6);
  const shots = evidenceShots(actionable, 8);
  const pages = report.crawlSummary?.pagesScanned;

  const barrierHtml = barriers
    .map(
      (b) => `<article class="barrier">
      <div class="barrier-top">
        <span class="badge ${impactClass(b.impact)}">${escapeHtml(impactPlain(b.impact))}</span>
        <strong>${escapeHtml(b.name)}</strong>
        <span class="meta">WCAG ${escapeHtml(b.criterion)} · seen ${b.count}×</span>
      </div>
      <p>${escapeHtml(b.visitor)}</p>
    </article>`
    )
    .join("");

  const shotHtml = shots.length
    ? `<div class="shots">${shots
        .map(
          (s) => `<figure class="shot">
        <img src="data:image/jpeg;base64,${s.screenshotBase64}" alt=""/>
        <figcaption class="shot-meta">
          <span class="badge ${impactClass(s.impact)}">${escapeHtml(impactPlain(s.impact))}</span>
          <span> WCAG ${escapeHtml(s.wcagCriterion)}</span>
          <p>${escapeHtml(visitorLine(s))}</p>
          <p class="url">${escapeHtml(s.pageUrl)}</p>
        </figcaption>
      </figure>`
        )
        .join("")}</div>`
    : `<p class="lede">No issue screenshots were stored for this scan. Re-run a sales scan with evidence capture enabled to populate proof images.</p>`;

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/>
<title>Executive accessibility brief — ${reportBrandLabel()}</title>
<style>${reportDocumentCss()}</style></head><body><div class="page">
  ${reportHeaderHtml({
    productLine: `${reportBrandLabel()} · Executive brief`,
    metaRight: `Scan ${escapeHtml(report.scanId)}`,
  })}

  <p class="cover-note">Use this brief to discuss fixes, redesign, or monitoring — not legal risk. Health score is an automated indicator only.</p>

  <section>
    <h2>1. Snapshot</h2>
    <div class="hero">
      <div>
        <div class="score">${score}</div>
        <div class="score-label">Site health / 100<br/>automated indicator</div>
      </div>
      <div>
        <p class="meta"><strong>Target:</strong> ${escapeHtml(report.targetUrl)}</p>
        <p class="meta"><strong>Completed:</strong> ${escapeHtml(report.completedAt)}</p>
        <p class="meta"><strong>Problems found:</strong> ${actionable.length}${
          pages != null ? ` · <strong>Pages checked:</strong> ${pages}` : ""
        }</p>
        <div class="sev" aria-label="Severity breakdown">
          <span class="c">Blocks many · ${byImpact.critical}</span>
          <span class="s">Hard for many · ${byImpact.serious}</span>
          <span class="m">Gets in the way · ${byImpact.moderate}</span>
          <span class="n">Small friction · ${byImpact.minor}</span>
        </div>
      </div>
    </div>
  </section>

  <section>
    <h2>2. What visitors struggle with</h2>
    <p class="lede">Lead with these talking points when pitching remediation or redesign.</p>
    ${barrierHtml || `<p class="lede">No high-signal barriers grouped from this run.</p>`}
  </section>

  <section>
    <h2>3. Proof</h2>
    <p class="lede">Real captures from the scanner${shots.length ? ` (${shots.length} shown)` : ""}.</p>
    ${shotHtml}
  </section>

  <p class="disclaimer">${escapeHtml(DISCLAIMER)}</p>
  ${reportFooterHtml(report.scanId)}
</div></body></html>`;
}

/** Technical PDF — same 7MM chrome on every page of content. */
export function renderTechnicalHtml(report: ScanReport): string {
  const actionable = actionableIssues(report).slice(0, 160);
  const score = complianceScore(report);
  const byImpact = countByImpact(actionable.filter((i) => i.status === "fail" || i.status === "warning"));

  const findingBlocks = actionable
    .map((i) => {
      const rule = getRuleById(i.wcagCriterion);
      const shot =
        i.screenshotBase64 && i.screenshotBase64.length > 32
          ? `<img src="data:image/jpeg;base64,${i.screenshotBase64}" alt=""/>`
          : "";
      return `<article class="finding">
        <div class="barrier-top">
          <span class="pill ${impactClass(i.impact)}">${escapeHtml(i.impact)} / ${escapeHtml(i.status)}</span>
          <strong>WCAG ${escapeHtml(i.wcagCriterion)}${rule ? ` — ${escapeHtml(rule.name)}` : ""}</strong>
        </div>
        <p class="meta url">${escapeHtml(i.pageUrl)}${i.viewport ? ` · ${escapeHtml(i.viewport)}` : ""}</p>
        ${i.selector ? `<p class="meta"><strong>Selector:</strong> <code>${escapeHtml(i.selector)}</code></p>` : ""}
        <p><strong>Observed:</strong> ${escapeHtml(i.actualBehavior?.slice(0, 420) ?? "")}</p>
        <p><strong>Expected:</strong> ${escapeHtml(i.expectedBehavior?.slice(0, 280) ?? "")}</p>
        <p><strong>Fix:</strong> ${escapeHtml(i.recommendedFix?.slice(0, 420) ?? "")}</p>
        ${
          i.reproductionSteps?.length
            ? `<p class="meta"><strong>Repro:</strong> ${escapeHtml(i.reproductionSteps.slice(0, 4).join(" → "))}</p>`
            : ""
        }
        ${shot}
      </article>`;
    })
    .join("");

  const summaryRows = IMPACT_ORDER.map(
    (k) => `<tr><td>${escapeHtml(impactPlain(k))}</td><td>${byImpact[k] ?? 0}</td></tr>`
  ).join("");

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/>
<title>Technical accessibility report — ${reportBrandLabel()}</title>
<style>${reportDocumentCss()}</style></head><body><div class="page">
  ${reportHeaderHtml({
    productLine: `${reportBrandLabel()} · Technical report`,
    metaRight: `Scan ${escapeHtml(report.scanId)}`,
  })}

  <p class="meta">Target ${escapeHtml(report.targetUrl)} · Completed ${escapeHtml(report.completedAt)} · Health ${score}/100</p>
  ${
    report.crawlSummary
      ? `<p class="meta">Crawl: ${report.crawlSummary.pagesScanned} page(s) audited · sitemap ${report.crawlSummary.sitemapUrlsFound} URL(s)</p>`
      : ""
  }

  <section>
    <h2>Severity summary</h2>
    <table><thead><tr><th>Severity</th><th>Count</th></tr></thead><tbody>${summaryRows}</tbody></table>
  </section>

  <section>
    <h2>Findings (max 160)</h2>
    <p class="lede">WCAG mapping, evidence text, and screenshots when captured — keep the conversation on remediations, not legal risk.</p>
    ${findingBlocks || `<p class="lede">No actionable findings in this report.</p>`}
  </section>

  <p class="disclaimer">${escapeHtml(report.disclaimer || DISCLAIMER)}</p>
  ${reportFooterHtml(report.scanId)}
</div></body></html>`;
}
