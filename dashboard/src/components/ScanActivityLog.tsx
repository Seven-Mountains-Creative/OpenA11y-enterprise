import type { ScanProgressPayload } from "@global-wcag/shared";
import type { StreamLine } from "../lib/scanner.js";

export type LogEntry =
  | { kind: "line"; text: string; at: string }
  | { kind: "progress"; payload: ScanProgressPayload };

export function ScanActivityLog({ entries }: { entries: LogEntry[] }) {
  return (
    <div className="card activity-log" data-reveal>
      <h4>Scan activity</h4>
      {entries.length === 0 ? (
        <p className="muted-sm" style={{ margin: 0 }}>
          Progress lines appear here during a run.
        </p>
      ) : (
        <ul>
          {entries.map((e, i) => (
            <li key={i}>
              {e.kind === "progress" ? (
                <>
                  <span className="phase">[{e.payload.phase}]</span> {e.payload.message}
                  <span className="muted-sm"> · {new Date(e.payload.at).toLocaleTimeString()}</span>
                </>
              ) : (
                <>
                  <span className="muted-sm">{e.at}</span> {e.text}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function streamLineToLogEntry(line: StreamLine): LogEntry | null {
  if (line.type === "heartbeat") {
    return { kind: "line", text: "…still working (heartbeat)", at: line.at };
  }
  if (line.type === "log") {
    return { kind: "line", text: line.message, at: line.at };
  }
  if (line.type === "progress") {
    const { type: _t, ...payload } = line;
    return { kind: "progress", payload };
  }
  return null;
}
