import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { ScanReport } from "@global-wcag/shared";
import { WCAG22_RULES } from "@global-wcag/shared";
import { AnimatedScore } from "../components/AnimatedScore.js";
import { ScanActivityLog, streamLineToLogEntry, type LogEntry } from "../components/ScanActivityLog.js";
import { ScanReportView } from "../components/ScanReportView.js";
import { HeroHighlight } from "../components/effects/HeroHighlight.js";
import { MovingBorder } from "../components/effects/MovingBorder.js";
import { TextGenerateEffect } from "../components/effects/TextGenerateEffect.js";
import { BRAND } from "../brand.js";
import { useAuth } from "../context/AuthContext.js";
import { useScanStatus } from "../context/ScanStatusContext.js";
import { useGsapReveal } from "../hooks/useGsapReveal.js";
import {
  actionableIssues,
  complianceScore,
  downloadJson,
  downloadText,
  issuesToCsv,
} from "../lib/exports.js";
import { downloadJobPdf, runRemoteScanStream } from "../lib/scanner.js";

export function HomePage() {
  const { can } = useAuth();
  const canLaunchScan = can("scan:create");
  const [url, setUrl] = useState("https://example.com");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ScanReport | null>(null);
  const [lastJobId, setLastJobId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [screenshots, setScreenshots] = useState(false);
  const [scanUa, setScanUa] = useState("");
  const [wafHeaderName, setWafHeaderName] = useState("");
  const [wafHeaderValue, setWafHeaderValue] = useState("");
  const [pleskBypass, setPleskBypass] = useState(true);
  const [pleskTrust, setPleskTrust] = useState(true);
  const [crawlSite, setCrawlSite] = useState(true);
  const [maxPages, setMaxPages] = useState(150);
  const [followInPageLinks, setFollowInPageLinks] = useState(false);
  const [samplePerPattern, setSamplePerPattern] = useState(1);
  const [showWaf, setShowWaf] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const reportRevealRef = useRef<HTMLDivElement>(null);

  const score = useMemo(() => (report ? complianceScore(report) : null), [report]);
  const actionable = useMemo(() => (report ? actionableIssues(report) : []), [report]);
  const failCount = useMemo(() => actionable.filter((i) => i.status === "fail").length, [actionable]);
  const wcag22New = useMemo(() => WCAG22_RULES.filter((r) => r.isWcag22New), []);

  const { setScanning, setPhase } = useScanStatus();

  const appendLog = (entry: LogEntry) => {
    setLogs((prev) => [...prev.slice(-400), entry]);
    if (entry.kind === "progress") {
      setPhase(entry.payload.phase, entry.payload.message);
    }
  };

  const logRevealRef = useRef<HTMLDivElement>(null);

  useGsapReveal(reportRevealRef, [report?.scanId], {
    selector: ".card, .issue-card",
    stagger: 0.05,
  });

  useGsapReveal(logRevealRef, [busy, logs.length], {
    selector: ".activity-log",
    stagger: 0.05,
  });

  return (
    <div>
      <header className="hero-panel">
        <p className="hero-eyebrow">Open source · MIT · local-first</p>
        <HeroHighlight as="h1">{BRAND.name}</HeroHighlight>
        <TextGenerateEffect
          words="Crawl your site, run axe-core and custom checks, and ship accessibility triage with confidence."
          className="hero-sub"
        />
        <p className="muted-sm hero-meta">
          UI effects inspired by{" "}
          <a href="https://ui.aceternity.com/components" target="_blank" rel="noreferrer">
            Aceternity UI
          </a>{" "}
          · unified blur-reveal motion
        </p>
      </header>

      <div className="callout">
        <strong>WCAG 2.2 coverage.</strong> The official specification lists every normative success criterion (A / AA /
        AAA), many of which need manual judgment or specific user flows. This dashboard runs the{" "}
        <strong>axe-core</strong> ruleset (automated subset), custom heuristics, and reflow checks — useful for
        regression triage, not a legal conformance certificate. For the full standard see{" "}
        <a href="https://www.w3.org/TR/WCAG22/">W3C WCAG 2.2</a>.{" "}
        <Link to="/manual-aa">Open the Manual AA guide</Link> for what to test by hand, tools, and a full A/AA checklist
        linked to Understanding docs.
      </div>

      <div className={`card ${busy ? "card--scanning" : ""}`}>
        <h3>Run scan</h3>
        <p className="muted">
          With <strong>Crawl site</strong>, the scanner reads <code>robots.txt</code> and sitemaps (same origin), drops
          Elementor / ajax / preview-style URLs, samples duplicate-heavy paths (products, events, blog posts), and only
          follows in-page links if you opt in. Progress streams as <code>crawl</code> → <code>navigate</code> →
          viewport → axe → custom → reflow.
        </p>

        <div className="row" style={{ marginTop: "0.75rem" }}>
          <label className="row" style={{ margin: 0, alignItems: "center", gap: "0.5rem" }}>
            <input type="checkbox" checked={crawlSite} onChange={(e) => setCrawlSite(e.target.checked)} />
            <span>Crawl site (sitemap-first)</span>
          </label>
          <label className="row" style={{ margin: 0, alignItems: "center", gap: "0.5rem" }}>
            <span>Max pages</span>
            <input
              type="number"
              min={1}
              max={500}
              value={maxPages}
              onChange={(e) => setMaxPages(Number(e.target.value) || 150)}
              style={{ width: 72 }}
              disabled={!crawlSite}
            />
          </label>
          <label className="row" style={{ margin: 0, alignItems: "center", gap: "0.5rem" }}>
            <span>Per pattern</span>
            <input
              type="number"
              min={1}
              max={20}
              value={samplePerPattern}
              onChange={(e) => setSamplePerPattern(Number(e.target.value) || 1)}
              style={{ width: 52 }}
              disabled={!crawlSite}
              title="URLs kept per product / event / blog-style path group"
            />
          </label>
          <label className="row" style={{ margin: 0, alignItems: "center", gap: "0.5rem" }}>
            <input
              type="checkbox"
              checked={followInPageLinks}
              onChange={(e) => setFollowInPageLinks(e.target.checked)}
              disabled={!crawlSite}
            />
            <span>Follow links on each page</span>
          </label>
        </div>

        <button type="button" className="btn-ghost" onClick={() => setShowWaf(!showWaf)} style={{ marginTop: "0.65rem" }}>
          {showWaf ? "Hide" : "Show"} Cloudflare / WAF options
        </button>

        {showWaf && (
          <div className="stack" style={{ marginTop: "0.75rem", maxWidth: 720 }}>
            <label>
              User-Agent (optional)
              <input value={scanUa} onChange={(e) => setScanUa(e.target.value)} placeholder="Chrome-like UA" />
            </label>
            <div className="row row--stretch">
              <label className="grow">
                WAF header name
                <input
                  value={wafHeaderName}
                  onChange={(e) => setWafHeaderName(e.target.value)}
                  placeholder="X-GWCAG-Audit"
                />
              </label>
              <label className="grow">
                WAF header value
                <input
                  value={wafHeaderValue}
                  onChange={(e) => setWafHeaderValue(e.target.value)}
                  placeholder="shared secret"
                />
              </label>
            </div>
            <label className="row" style={{ margin: 0, alignItems: "center", gap: "0.5rem" }}>
              <input type="checkbox" checked={pleskBypass} onChange={(e) => setPleskBypass(e.target.checked)} />
              <span>Dismiss Plesk technical-domain interstitial</span>
            </label>
            <label className="row" style={{ margin: 0, alignItems: "center", gap: "0.5rem" }}>
              <input type="checkbox" checked={pleskTrust} onChange={(e) => setPleskTrust(e.target.checked)} />
              <span>Tick “trusted 90 days” on Plesk when present</span>
            </label>
          </div>
        )}

        <div className="row" style={{ marginTop: "1rem" }}>
          <input value={url} onChange={(e) => setUrl(e.target.value)} style={{ flex: "1 1 280px" }} />
          <label className="row" style={{ margin: 0, alignItems: "center", gap: "0.35rem", whiteSpace: "nowrap" }}>
            <input type="checkbox" checked={screenshots} onChange={(e) => setScreenshots(e.target.checked)} />
            <span className="muted-sm">Screenshots</span>
          </label>
          {busy ? (
            <button
              type="button"
              className="danger"
              onClick={() => {
                abortRef.current?.abort();
              }}
            >
              Cancel
            </button>
          ) : null}
          {!busy && canLaunchScan ? (
            <MovingBorder
              className="scan-cta"
              innerClassName="scan-cta__inner"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setScanning(true, { phase: "starting", message: url });
                setErr(null);
                setReport(null);
                setLastJobId(null);
                setLogs([]);
                const ac = new AbortController();
                abortRef.current = ac;
                try {
                  const extraHeaders =
                    wafHeaderName.trim() && wafHeaderValue
                      ? { [wafHeaderName.trim()]: wafHeaderValue }
                      : undefined;
                  const next = await runRemoteScanStream(
                    url,
                    (line) => {
                      if (line.type === "job") {
                        setLastJobId(line.jobId);
                        return;
                      }
                      const entry = streamLineToLogEntry(line);
                      if (entry) appendLog(entry);
                    },
                    {
                      captureScreenshots: screenshots,
                      signal: ac.signal,
                      userAgent: scanUa.trim() || undefined,
                      extraHeaders,
                      pleskInterstitialBypass: pleskBypass,
                      pleskTrustTechnicalDomain: pleskTrust,
                      crawlSite,
                      maxPages: crawlSite ? maxPages : undefined,
                      followInPageLinks: crawlSite ? followInPageLinks : undefined,
                      crawlSamplePerDuplicatePattern: crawlSite ? samplePerPattern : undefined,
                    }
                  );
                  setReport(next);
                } catch (e) {
                  if ((e as Error).name === "AbortError") {
                    appendLog({
                      kind: "line",
                      text: "Cancelled by user.",
                      at: new Date().toISOString(),
                    });
                    setErr("Scan cancelled.");
                  } else {
                    setErr(e instanceof Error ? e.message : String(e));
                  }
                } finally {
                  setBusy(false);
                  setScanning(false);
                  abortRef.current = null;
                }
              }}
            >
              Scan site
            </MovingBorder>
          ) : null}
          {!canLaunchScan ? (
            <p className="muted-sm" style={{ margin: 0 }}>
              Your role cannot launch scans.{" "}
              <Link to="/login">Sign in</Link> with a role that has <code>scan:create</code>, or open the{" "}
              <Link to="/sales">Sales portal</Link> if you are on the sales team.
            </p>
          ) : null}
        </div>

        {busy && (
          <p className="muted-sm" style={{ marginTop: "0.65rem", marginBottom: 0 }}>
            Long runs still emit heartbeats and phase lines — only worry if nothing new appears for several minutes.
          </p>
        )}
        {err ? <p className="err-text">{err}</p> : null}
      </div>

      {(busy || logs.length > 0) && (
        <div ref={logRevealRef} className="activity-log-wrap">
          <ScanActivityLog entries={logs} />
        </div>
      )}

      {report && (
        <div ref={reportRevealRef}>
          <div className="card">
            <h3>Summary</h3>
            <p className="score-line">
              Heuristic score (not a conformance claim):{" "}
              <strong>
                {score != null ? <AnimatedScore value={score} /> : "—"}
              </strong>
              /100
            </p>
            <p className="muted">
              Issues in report: {report.issues.length}
              {actionable.length !== report.issues.length
                ? ` (${actionable.length} automated/heuristic, ${report.issues.length - actionable.length} manual checklist)`
                : ""}
            </p>
            <p className="muted-sm">
              Actionable: {actionable.length} row(s)
              {failCount > 0 ? ` · ${failCount} marked fail` : ""}. Heuristic score ({score}/100) counts every WCAG
              criterion as “needs review” until you document passes — a low number is normal and does not mean the site
              failed 56% of accessibility.
            </p>
            {report.contrastFalsePositivesSuppressed ? (
              <p className="muted-sm">
                {report.contrastFalsePositivesSuppressed} axe contrast flag(s) were not listed — in-page
                re-check showed WCAG AA contrast at the painted pixels (common Elementor/sticky false positives).
              </p>
            ) : null}
            {report.crawlSummary ? (
              <p className="muted-sm">
                Crawl: {report.crawlSummary.pagesScanned} page(s) audited ·{" "}
                {report.crawlSummary.urlsQueuedForAudit ?? report.crawlSummary.sitemapUrlsFound} URL(s) queued after
                sampling · {report.crawlSummary.sitemapUrlsFound} post-filter sitemap URL(s) ·{" "}
                {report.crawlSummary.sitemapDocumentsFetched} sitemap file(s)
                {report.crawlSummary.followInPageLinks ? " · link following on" : " · link following off"}
                {report.crawlSummary.queueCap ? ` · queue cap ${report.crawlSummary.queueCap}` : ""}
              </p>
            ) : null}
            <div className="export-row">
              <button type="button" onClick={() => downloadJson(`scan-${report.scanId}.json`, report)}>
                JSON export
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadText(`scan-${report.scanId}.csv`, issuesToCsv(report), "text/csv;charset=utf-8")
                }
              >
                CSV export
              </button>
              {lastJobId ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      void downloadJobPdf(lastJobId, "executive").catch((e) =>
                        setErr(e instanceof Error ? e.message : String(e))
                      );
                    }}
                  >
                    Executive PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void downloadJobPdf(lastJobId, "technical").catch((e) =>
                        setErr(e instanceof Error ? e.message : String(e))
                      );
                    }}
                  >
                    Technical PDF
                  </button>
                </>
              ) : null}
            </div>
            {lastJobId ? (
              <p className="muted-sm">
                Server PDFs for job <code>{lastJobId}</code> (authorized session required). Email delivery uses SMTP when
                configured; otherwise console adapter in development.
              </p>
            ) : null}
            <p className="muted-sm" style={{ marginBottom: 0, marginTop: "0.75rem" }}>
              {report.disclaimer}
            </p>
          </div>
          <div className="card">
            <ScanReportView report={report} />
          </div>
        </div>
      )}

      <div className="card">
        <h3>WCAG 2.2 additions (registry)</h3>
        <ul className="registry-list">
          {wcag22New.map((r) => (
            <li key={r.id}>
              <strong style={{ color: "var(--text)" }}>{r.id}</strong> {r.name} ({r.level}) — {r.automationLevel}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
