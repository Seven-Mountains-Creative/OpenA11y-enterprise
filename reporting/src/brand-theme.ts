import {
  BRAND_COLORS,
  ORG_BRAND,
  PRODUCT_BRAND,
  resolveReportBrandName,
  resolveReportOrgName,
} from "@global-wcag/shared";
import { escapeHtml } from "./sanitize.js";

export const REPORT_THEME = {
  colors: BRAND_COLORS,
  org: ORG_BRAND,
  product: PRODUCT_BRAND,
} as const;

export function reportBrandLabel(): string {
  return escapeHtml(resolveReportBrandName());
}

export function reportOrgLabel(): string {
  return escapeHtml(resolveReportOrgName());
}

/** Shared CSS for every PDF page (cover, body, footer). */
export function reportDocumentCss(): string {
  const c = BRAND_COLORS;
  return `
    :root{
      --ink:${c.ink};--muted:${c.muted};--paper:${c.paper};--card:#ffffff;
      --line:#c5d4ce;--green:${c.green};--green-soft:#d8e8dc;--purple:${c.purple};
      --crit:#7f1d1d;--ser:#9a3412;--mod:#713f12;--min:#334155;
    }
    *{box-sizing:border-box}
    body{font-family:"DM Sans",Segoe UI,system-ui,sans-serif;color:var(--ink);margin:0;padding:0;line-height:1.5;background:var(--paper)}
    .page{padding:28px 32px 48px;position:relative;min-height:100vh}
    h1,h2,h3{font-family:Oswald,"Arial Narrow",Segoe UI,sans-serif;letter-spacing:0.02em;margin:0 0 0.4rem;font-weight:600}
    h1{font-size:26px}
    h2{font-size:15px;text-transform:uppercase;letter-spacing:0.1em;color:var(--green);margin-top:1.6rem;padding-bottom:6px;border-bottom:1px solid var(--line)}
    .brand{display:flex;justify-content:space-between;gap:12px;align-items:flex-end;border-bottom:3px solid var(--green);padding-bottom:14px;margin-bottom:20px}
    .brand-org{font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:var(--purple);font-family:Oswald,"Arial Narrow",sans-serif}
    .brand-product{font-size:22px;font-family:Oswald,"Arial Narrow",Segoe UI,sans-serif}
    .meta{color:var(--muted);font-size:12px;margin:0}
    .hero{display:grid;grid-template-columns:140px 1fr;gap:20px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px;margin:16px 0}
    .score{font-size:56px;line-height:1;font-weight:700;color:var(--green);font-variant-numeric:tabular-nums;font-family:Oswald,"Arial Narrow",sans-serif}
    .score-label{font-size:12px;color:var(--muted);margin-top:6px}
    .sev{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 0}
    .sev span{display:inline-flex;align-items:center;gap:6px;border-radius:6px;padding:4px 8px;font-size:11px;font-weight:700;color:#fff}
    .sev .c{background:var(--crit)}.sev .s{background:var(--ser)}.sev .m{background:var(--mod)}.sev .n{background:var(--min)}
    .lede{font-size:13px;color:var(--muted);margin:0 0 10px;max-width:40rem}
    .barrier{border:1px solid var(--line);border-radius:10px;background:var(--card);padding:12px 14px;margin:10px 0;page-break-inside:avoid}
    .barrier-top{display:flex;flex-wrap:wrap;gap:8px;align-items:baseline}
    .badge{display:inline-block;font-size:10px;font-weight:700;padding:3px 7px;border-radius:4px;color:#fff}
    .badge.c{background:var(--crit)}.badge.s{background:var(--ser)}.badge.m{background:var(--mod)}.badge.n{background:var(--min)}
    .shots{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:10px}
    .shot{border:1px solid var(--line);border-radius:10px;background:var(--card);overflow:hidden;page-break-inside:avoid}
    .shot img{display:block;width:100%;max-height:150px;object-fit:contain;background:#0a0c0b}
    .shot-meta{padding:10px 12px;font-size:11px}
    .shot-meta p{margin:4px 0 0}
    .url{word-break:break-all;color:var(--muted)}
    table{width:100%;border-collapse:collapse;font-size:11px;background:var(--card)}
    th,td{border-bottom:1px solid var(--line);text-align:left;padding:8px 6px;vertical-align:top}
    th{font-size:10px;text-transform:uppercase;letter-spacing:0.06em;color:var(--muted);background:var(--green-soft)}
    .pill{display:inline-block;padding:2px 7px;border-radius:4px;font-size:10px;font-weight:700;color:#fff}
    .pill.c{background:var(--crit)}.pill.s{background:var(--ser)}.pill.m{background:var(--mod)}.pill.n{background:var(--min)}
    .finding{border:1px solid var(--line);border-radius:10px;background:var(--card);padding:12px 14px;margin:12px 0;page-break-inside:avoid}
    .finding img{max-width:100%;max-height:170px;object-fit:contain;border:1px solid var(--line);border-radius:6px;margin-top:8px;background:#0a0c0b}
    .disclaimer{font-size:11px;color:var(--muted);border-top:1px solid var(--line);padding-top:14px;margin-top:28px}
    .cover-note{background:var(--green-soft);border-left:4px solid var(--purple);border-radius:8px;padding:12px 14px;font-size:12px;margin:12px 0}
    .page-foot{position:running(pageFoot);display:flex;justify-content:space-between;gap:12px;font-size:9px;letter-spacing:0.08em;text-transform:uppercase;color:var(--muted);border-top:1px solid var(--line);padding-top:8px;margin-top:28px}
    .page-foot strong{color:var(--green);font-weight:600}
    @page{margin:18mm 14mm 20mm}
    @media print{
      body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .shots{grid-template-columns:1fr 1fr}
      .page{min-height:auto;padding-bottom:24px}
    }
  `;
}

export function reportHeaderHtml(opts: { productLine: string; metaRight: string }): string {
  return `<header class="brand">
    <div>
      <div class="brand-org">${reportOrgLabel()}</div>
      <div class="brand-product">${opts.productLine}</div>
    </div>
    <p class="meta">${opts.metaRight}</p>
  </header>`;
}

export function reportFooterHtml(scanId: string): string {
  return `<footer class="page-foot">
    <span><strong>${reportOrgLabel()}</strong> · ${reportBrandLabel()}</span>
    <span>Scan ${escapeHtml(scanId)}</span>
  </footer>`;
}
