import { useEffect, useMemo, useRef, useState } from "react";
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
import { PageShell } from "../components/PageShell.js";
import { EmptyState } from "../components/EmptyState.js";
import { ErrorAlert } from "../components/ErrorAlert.js";
import { Button, Checkbox, Input, PageTabs } from "../components/ui/index.js";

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
  const [homeTab, setHomeTab] = useState("scan");
  const abortRef = useRef<AbortController | null>(null);
  const reportRevealRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (busy) setHomeTab("activity");
  }, [busy]);
  useEffect(() => {
    if (report) setHomeTab("report");
  }, [report]);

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
    <PageShell background="aurora-blur" hideHeader>
    <div>
      <header className="hero-panel">
        <p className="hero-eyebrow">Developer tools</p>
        <HeroHighlight as="h1">Run a scan</HeroHighlight>
        <TextGenerateEffect
          words="Enter a URL, crawl the site, and review accessibility findings you can share with your team."
          className="hero-sub"
        />
        <p className="muted-sm hero-meta">
          {BRAND.name} · open source · assists WCAG evaluation (not a legal certificate)
        </p>
      </header>

      <PageTabs
        aria-label="Scanner sections"
        value={homeTab}
        onValueChange={setHomeTab}
        tabs={[
          {
            id: "scan",
            label: "Scan",
            panel: (
      <div className={busy ? "card card--scanning" : "card"}>
        <h2 className="section-panel__title">Website to check</h2>
        <p className="muted">
          Paste a URL and press <strong>Scan site</strong>. Turn on <strong>Crawl site</strong> to sample more pages
          from the sitemap (same website only). Optional WAF settings stay collapsed until you need them.
        </p>

        <div className="row" style={{ marginTop: "0.75rem" }}>
          <Checkbox checked={crawlSite} onChange={(e) => setCrawlSite(e.target.checked)} label="Crawl site (sitemap-first)" />
          <label className="row" style={{ margin: 0, alignItems: "center", gap: "0.5rem" }}>
            <span>Max pages</span>
            <Input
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
            <Input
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
          <Checkbox
            checked={followInPageLinks}
            onChange={(e) => setFollowInPageLinks(e.target.checked)}
            disabled={!crawlSite}
            label="Follow links on each page"
          />
        </div>

        <Button type="button" variant="ghost" onClick={() => setShowWaf(!showWaf)} style={{ marginTop: "0.65rem" }}>
          {showWaf ? "Hide" : "Show"} Cloudflare / WAF options
        </Button>

        {showWaf && (
          <div className="stack" style={{ marginTop: "0.75rem", maxWidth: 720 }}>
            <label>
              User-Agent (optional)
              <Input value={scanUa} onChange={(e) => setScanUa(e.target.value)} placeholder="Chrome-like UA" />
            </label>
            <div className="row row--stretch">
              <label className="grow">
                WAF header name
                <Input
                  value={wafHeaderName}
                  onChange={(e) => setWafHeaderName(e.target.value)}
                  placeholder="X-GWCAG-Audit"
                />
              </label>
              <label className="grow">
                WAF header value
                <Input
                  value={wafHeaderValue}
                  onChange={(e) => setWafHeaderValue(e.target.value)}
                  placeholder="shared secret"
                />
              </label>
            </div>
            <Checkbox
              checked={pleskBypass}
              onChange={(e) => setPleskBypass(e.target.checked)}
              label="Dismiss Plesk technical-domain interstitial"
            />
            <Checkbox
              checked={pleskTrust}
              onChange={(e) => setPleskTrust(e.target.checked)}
              label="Tick “trusted 90 days” on Plesk when present"
            />
          </div>
        )}

        <div className="row" style={{ marginTop: "1rem" }}>
          <Input value={url} onChange={(e) => setUrl(e.target.value)} style={{ flex: "1 1 280px" }} />
          <Checkbox
            checked={screenshots}
            onChange={(e) => setScreenshots(e.target.checked)}
            label="Screenshots"
          />
          {busy ? (
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                abortRef.current?.abort();
              }}
            >
              Cancel
            </Button>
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
              Your account cannot start scans.{" "}
              <Link to="/login">Sign in</Link> with a scanning role, or use{" "}
              <Link to="/sales">Scan a website</Link> if you are on the sales team.
            </p>
          ) : null}
        </div>

        {busy && (
          <p className="muted-sm" style={{ marginTop: "0.65rem", marginBottom: 0 }}>
            Large crawls can take several minutes. Progress appears on the Activity tab.
          </p>
        )}
        {err ? (
          <ErrorAlert title="Scan could not finish" hint="Your settings are still here — fix the issue and try again.">
            {err}
          </ErrorAlert>
        ) : null}
      </div>
            ),
          },
          {
            id: "activity",
            label: "Activity",
            badge: logs.length || undefined,
            panel: (
              <div ref={logRevealRef} className="activity-log-wrap">
                {busy || logs.length > 0 ? (
                  <ScanActivityLog entries={logs} />
                ) : (
                  <EmptyState
                    title="No activity yet"
                    description="Start a scan from the Scan tab — progress appears here while it runs."
                    action={
                      <Button type="button" variant="secondary" onClick={() => setHomeTab("scan")}>
                        Go to Scan
                      </Button>
                    }
                  />
                )}
              </div>
            ),
          },
          {
            id: "report",
            label: "Report",
            badge: report ? "Ready" : undefined,
            panel: report ? (
              <div ref={reportRevealRef}>
                <h2 className="section-panel__title">Summary</h2>
                <p className="score-line">
                  Heuristic score (not a conformance claim):{" "}
                  <strong>{score != null ? <AnimatedScore value={score} /> : "—"}</strong>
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
                  {failCount > 0 ? ` · ${failCount} marked fail` : ""}. Heuristic score ({score}/100) is severity-weighted
                  findings health (SCORE_VERSION 5): critical/serious weigh more and can cap the number; passes never inflate it;
                  untested manual criteria and AAA-only axe rows are excluded. Not a conformance claim.
                </p>
                {report.contrastFalsePositivesSuppressed ? (
                  <p className="muted-sm">
                    {report.contrastFalsePositivesSuppressed} axe contrast flag(s) were not listed — in-page re-check
                    showed WCAG AA contrast at the painted pixels (common Elementor/sticky false positives).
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
                  <Button type="button" onClick={() => downloadJson(`scan-${report.scanId}.json`, report)}>
                    JSON export
                  </Button>
                  <Button
                    type="button"
                    onClick={() =>
                      downloadText(`scan-${report.scanId}.csv`, issuesToCsv(report), "text/csv;charset=utf-8")
                    }
                  >
                    CSV export
                  </Button>
                  {lastJobId ? (
                    <>
                      <Button
                        type="button"
                        onClick={() => {
                          void downloadJobPdf(lastJobId, "executive").catch((e) =>
                            setErr(e instanceof Error ? e.message : String(e))
                          );
                        }}
                      >
                        Executive PDF
                      </Button>
                      <Button
                        type="button"
                        onClick={() => {
                          void downloadJobPdf(lastJobId, "technical").catch((e) =>
                            setErr(e instanceof Error ? e.message : String(e))
                          );
                        }}
                      >
                        Technical PDF
                      </Button>
                    </>
                  ) : null}
                </div>
                {lastJobId ? (
                  <p className="muted-sm">
                    Server PDFs for job <code>{lastJobId}</code> (authorized session required). Email delivery uses SMTP
                    when configured; otherwise console adapter in development.
                  </p>
                ) : null}
                <p className="muted-sm" style={{ marginBottom: "0.75rem", marginTop: "0.75rem" }}>
                  {report.disclaimer}
                </p>
                <ScanReportView report={report} />
              </div>
            ) : (
              <EmptyState
                title="No report yet"
                description="Finish a scan to see the score, issues, and downloadable exports here."
                action={
                  <Button type="button" variant="secondary" onClick={() => setHomeTab("scan")}>
                    Go to Scan
                  </Button>
                }
              />
            ),
          },
          {
            id: "coverage",
            label: "Coverage",
            panel: (
              <>
                <div className="callout" style={{ marginBottom: "1rem" }}>
                  <strong>What these checks cover.</strong> Automated rules (axe-core), custom heuristics, and reflow
                  checks help you triage issues. They are not a legal conformance certificate. See{" "}
                  <a href="https://www.w3.org/TR/WCAG22/">W3C WCAG 2.2</a>
                  {" · "}
                  <Link to="/manual-aa">Manual checks guide</Link> for hand testing.
                </div>
                <h2 className="section-panel__title">Newer WCAG 2.2 criteria</h2>
                <ul className="registry-list">
                  {wcag22New.map((r) => (
                    <li key={r.id}>
                      <strong style={{ color: "var(--text)" }}>{r.id}</strong> {r.name} ({r.level}) —{" "}
                      {r.automationLevel}
                    </li>
                  ))}
                </ul>
              </>
            ),
          },
        ]}
      />
    </div>
    </PageShell>
  );
}
