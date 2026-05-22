import { useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import type { ScanReport } from "@global-wcag/shared";
import { ScanReportView } from "../components/ScanReportView.js";
import { complianceScore, developerPdfSummary, downloadJson } from "../lib/exports.js";
import { runRemoteScanStream } from "../lib/scanner.js";
import { useScanStatus } from "../context/ScanStatusContext.js";
import { streamLineToLogEntry } from "../components/ScanActivityLog.js";

const STORAGE_KEY = "wcag-crawler:lastReport";

export function SitePage() {
  const { siteId } = useParams();
  const [report, setReport] = useState<ScanReport | null>(null);
  const [busy, setBusy] = useState(false);
  const { setScanning, setPhase } = useScanStatus();

  useEffect(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        setReport(JSON.parse(raw) as ScanReport);
      } catch {
        /* ignore */
      }
    }
  }, []);

  return (
    <div>
      <h1>Site · {siteId}</h1>
      <div className="card">
        <p>
          Demo: re-run a streamed scan against example.com and persist the last report in this browser.
        </p>
        <button
          className="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setScanning(true, { phase: "starting", message: "example.com" });
            try {
              const next = await runRemoteScanStream("https://example.com", (line) => {
                const entry = streamLineToLogEntry(line);
                if (entry?.kind === "progress") {
                  setPhase(entry.payload.phase, entry.payload.message);
                }
              });
              setReport(next);
              localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
            } finally {
              setBusy(false);
              setScanning(false);
            }
          }}
        >
          {busy ? "Scanning…" : "Refresh sample scan"}
        </button>
      </div>
      {report && (
        <>
          <div className="card">
            <h3>Summary</h3>
            <p>Score: {complianceScore(report)}</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" onClick={() => downloadJson(`site-export.json`, report)}>
                Developer JSON
              </button>
              <button type="button" onClick={() => developerPdfSummary(report)}>
                Developer PDF
              </button>
            </div>
          </div>
          <div className="card">
            <ScanReportView report={report} />
          </div>
        </>
      )}
    </div>
  );
}
