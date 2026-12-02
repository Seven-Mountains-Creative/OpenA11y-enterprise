import { useState } from "react";
import type { ScanReport } from "@global-wcag/shared";
import { complianceScore } from "../lib/exports.js";
import { PageShell } from "../components/PageShell.js";
import { EmptyState } from "../components/EmptyState.js";
import { TableWrap } from "../components/TableWrap.js";
import { Field, PageTabs, Textarea } from "../components/ui/index.js";

export function ComparePage() {
  const [a, setA] = useState<ScanReport | null>(null);
  const [b, setB] = useState<ScanReport | null>(null);
  const [tab, setTab] = useState("paste");
  const [err, setErr] = useState<string | null>(null);

  function load(side: "a" | "b", text: string) {
    try {
      const parsed = JSON.parse(text) as ScanReport;
      const nextA = side === "a" ? parsed : a;
      const nextB = side === "b" ? parsed : b;
      if (side === "a") setA(parsed);
      else setB(parsed);
      setErr(null);
      if (nextA && nextB) setTab("diff");
    } catch {
      setErr("Invalid JSON — paste a full scan export.");
    }
  }

  return (
    <PageShell
      background="dot-field"
      title="Before / after comparison"
      description="Paste two full scan JSON exports to compare issue counts and heuristic scores."
    >
      {err ? <p className="err-text">{err}</p> : null}
      <PageTabs
        aria-label="Compare sections"
        value={tab}
        onValueChange={setTab}
        tabs={[
          {
            id: "paste",
            label: "Paste JSON",
            panel: (
              <div className="compare-grid">
                <Field label="Before">
                  <Textarea
                    rows={8}
                    onBlur={(e) => e.target.value && load("a", e.target.value)}
                    placeholder="Paste scan JSON…"
                  />
                </Field>
                <Field label="After">
                  <Textarea
                    rows={8}
                    onBlur={(e) => e.target.value && load("b", e.target.value)}
                    placeholder="Paste scan JSON…"
                  />
                </Field>
              </div>
            ),
          },
          {
            id: "diff",
            label: "Diff",
            badge: a && b ? "Ready" : undefined,
            panel:
              a && b ? (
                <TableWrap>
                  <table>
                    <thead>
                      <tr>
                        <th>Metric</th>
                        <th>Before</th>
                        <th>After</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>Heuristic score</td>
                        <td>{complianceScore(a)}</td>
                        <td>{complianceScore(b)}</td>
                      </tr>
                      <tr>
                        <td>Total issues</td>
                        <td>{a.issues.length}</td>
                        <td>{b.issues.length}</td>
                      </tr>
                    </tbody>
                  </table>
                </TableWrap>
              ) : (
                <EmptyState
                  title="Paste both exports first"
                  description="Use the Paste JSON tab for Before and After, then return here for the summary table."
                />
              ),
          },
        ]}
      />
    </PageShell>
  );
}
