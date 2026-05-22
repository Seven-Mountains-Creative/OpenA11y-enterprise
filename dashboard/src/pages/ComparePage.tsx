import { useState } from "react";
import type { ScanReport } from "@global-wcag/shared";
import { complianceScore } from "../lib/exports.js";

export function ComparePage() {
  const [a, setA] = useState<ScanReport | null>(null);
  const [b, setB] = useState<ScanReport | null>(null);

  function load(side: "a" | "b", text: string) {
    try {
      const parsed = JSON.parse(text) as ScanReport;
      if (side === "a") setA(parsed);
      else setB(parsed);
    } catch {
      alert("Invalid JSON");
    }
  }

  return (
    <div>
      <h1>Before / after comparison</h1>
      <div className="card">
        <p>Paste two full scan JSON exports to compare issue counts and heuristic scores.</p>
        <div className="compare-grid">
          <label>
            Before
            <textarea
              rows={8}
              onBlur={(e) => e.target.value && load("a", e.target.value)}
              placeholder="Paste scan JSON…"
            />
          </label>
          <label>
            After
            <textarea
              rows={8}
              onBlur={(e) => e.target.value && load("b", e.target.value)}
              placeholder="Paste scan JSON…"
            />
          </label>
        </div>
      </div>
      {a && b && (
        <div className="card">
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
        </div>
      )}
    </div>
  );
}
