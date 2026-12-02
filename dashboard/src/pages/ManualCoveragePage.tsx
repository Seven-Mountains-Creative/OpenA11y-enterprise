import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  WCAG22_RULES,
  wcagHowToMeetQuickRefUrl,
  wcagUnderstandingUrl,
  type WcagRuleDefinition,
} from "@global-wcag/shared";
import { PageShell } from "../components/PageShell.js";
import { TableWrap } from "../components/TableWrap.js";
import { PageTabs } from "../components/ui/index.js";

function sortCriterionId(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da !== db) return da - db;
  }
  return 0;
}

function verifyHint(r: WcagRuleDefinition): string {
  if (r.automationLevel === "manual") {
    return "Manual test — automation cannot judge this.";
  }
  if (r.automationLevel === "assisted") {
    return "Assisted + manual — confirm with AT / flows / visuals.";
  }
  return "Automatic rules help — still spot-check context and states.";
}

export function ManualCoveragePage() {
  const [guideTab, setGuideTab] = useState("scope");
  const aaCriteria = useMemo(
    () =>
      WCAG22_RULES.filter((r) => r.level === "A" || r.level === "AA").sort((x, y) =>
        sortCriterionId(x.id, y.id)
      ),
    []
  );

  const newAa = useMemo(() => aaCriteria.filter((r) => r.isWcag22New), [aaCriteria]);

  const aaaCriteria = useMemo(
    () =>
      WCAG22_RULES.filter((r) => r.level === "AAA").sort((x, y) =>
        sortCriterionId(x.id, y.id)
      ),
    []
  );

  return (
    <PageShell
      background="grainient"
      title="Manual testing for WCAG 2.2 AA"
      description={
        <>
          What the scanner does not prove, how to close the gap, and where each A/AA success criterion still needs human
          evidence. Normative text:{" "}
          <a href="https://www.w3.org/TR/WCAG22/">W3C WCAG 2.2 Recommendation</a> (12 December 2024).
        </>
      }
    >
      <PageTabs
        aria-label="Manual AA guide sections"
        value={guideTab}
        onValueChange={setGuideTab}
        tabs={[
          {
            id: "scope",
            label: "Scope",
            panel: (
              <>
                <div className="callout" style={{ marginBottom: "1rem" }}>
                  <strong>Not a conformance certificate.</strong> AA requires every Level A and AA criterion on the{" "}
                  <em>full page</em> (and complete processes where applicable), using only accessibility-supported
                  technologies. Use this guide alongside automated runs, then document pass/fail/NA with dated evidence.
                </div>
                <h3 className="section-panel__title">Professional evaluation scope (WCAG 2.2)</h3>
                <p className="muted">
                  Conformance is defined for <strong>whole web pages</strong>—including each responsive breakpoint the
                  page presents without a separate URI, embedded third-party widgets, and non-interference success
                  criteria that apply to all content on the page (for example audio control, pause/stop/hide, keyboard
                  traps, flashing). Treat UX evaluation as <em>task- and outcomes-based</em>: verify that real people can
                  perceive, operate, understand, and use the interface with mainstream and assistive technology, not only
                  that individual components look correct in isolation.
                </p>
                <ul className="registry-list">
                  <li>
                    <strong>Full site coverage</strong> — Inventory templates, locales, authenticated areas, and{" "}
                    <em>complete processes</em> (search to purchase, enroll, book, authenticate, support). Every step in a
                    process must meet the claimed level.
                  </li>
                  <li>
                    <strong>Representative content</strong> — Media-heavy pages, data tables, maps, carts, and long forms
                    each exercise different success criteria; a marketing home page alone is never sufficient scope.
                  </li>
                  <li>
                    <strong>Evidence</strong> — For each criterion: date, URL, viewport, tool, result, and artifacts
                    (screenshots, recordings, accessibility tree excerpts). Map findings to{" "}
                    <a href="https://www.w3.org/TR/WCAG22/#conformance">WCAG 2.2 conformance requirements</a> when
                    reporting.
                  </li>
                </ul>
              </>
            ),
          },
          {
            id: "automation",
            label: "Automation",
            panel: (
              <>
                <h3 className="section-panel__title">What this stack automates</h3>
                <p className="muted">
                  Your scans combine axe-core, DOM heuristics, a reflow pass, and registry-driven review rows. Treat
                  everything below as <strong>triaging</strong>, not proof.
                </p>
                <ul className="registry-list">
                  <li>
                    <strong>axe-core</strong> — tags <code>wcag2a</code>, <code>wcag2aa</code>, <code>wcag21a</code>,{" "}
                    <code>wcag21aa</code>, <code>wcag22aa</code>; optional <code>best-practice</code> if enabled on the
                    request.
                  </li>
                  <li>
                    <strong>Custom heuristics</strong> — language/title/charset/viewport/meta refresh; landmarks/skip/main/
                    headings; images, maps, inline SVG; iframes/frames/objects; links and buttons; form labels/names/
                    tabindex; fieldsets; tables; autoplay/marquee/video tracks; duplicate <code>id</code>;{" "}
                    <code>aria-hidden</code> vs focusables; <code>aria-live</code> tokens.
                  </li>
                  <li>
                    <strong>Reflow</strong> — horizontal overflow hint at a narrow viewport (exceptions exist in 1.4.10).
                  </li>
                  <li>
                    <strong>Principle checklists + WCAG 2.2 “new” stubs</strong> — <code>manual_template</code> rows listing
                    criteria or new 2.2 SCs; they remind you what to evidence, not that you passed.
                  </li>
                </ul>
                <p className="muted-sm">
                  <Link to="/">← Back to Overview</Link> to run a scan, then return here while you work through open items.
                </p>
                <h3 className="section-panel__title">Tools to keep installed</h3>
                <TableWrap>
                  <table>
                    <thead>
                      <tr>
                        <th>Tool</th>
                        <th>Role</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>
                          <a href="https://www.deque.com/axe/devtools/">axe DevTools</a> (browser extension)
                        </td>
                        <td>Interactive rerun of many axe rules; inspect issues in context.</td>
                      </tr>
                      <tr>
                        <td>
                          <a href="https://wave.webaim.org/extension/">WAVE</a>
                        </td>
                        <td>Visual overlay for structural/contrast flags; good for quick passes.</td>
                      </tr>
                      <tr>
                        <td>
                          <a href="https://www.nvaccess.org/download/">NVDA</a> (Windows) / VoiceOver (macOS/iOS)
                        </td>
                        <td>Screen reader passes for name/role/value, announcements, landmarks.</td>
                      </tr>
                      <tr>
                        <td>Browser zoom + text-only resize to 200%</td>
                        <td>1.4.4; pair with reflow and text-spacing overrides (1.4.12).</td>
                      </tr>
                      <tr>
                        <td>DevTools: reduced motion, contrast, device toolbar</td>
                        <td>2.3.3, 1.4.x, mobile orientation and target size spot checks.</td>
                      </tr>
                      <tr>
                        <td>Keyboard only (unplug mouse)</td>
                        <td>2.1.x, 2.4.7, 2.4.11, focus order, modals, skip links.</td>
                      </tr>
                      <tr>
                        <td>Screen recording</td>
                        <td>Evidence for obscured focus, timing, media, and multi-step flows.</td>
                      </tr>
                    </tbody>
                  </table>
                </TableWrap>
              </>
            ),
          },
          {
            id: "practice",
            label: "Practice",
            panel: (
              <>
                <h3 className="section-panel__title">Official references</h3>
                <TableWrap>
                  <table>
                    <thead>
                      <tr>
                        <th>Resource</th>
                        <th>Use for</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>
                          <a href="https://www.w3.org/WAI/WCAG22/quickref/?versions=2.2&levels=aa">
                            How to Meet WCAG 2.2 (Quick Reference)
                          </a>
                        </td>
                        <td>Filterable checklist of every SC with techniques.</td>
                      </tr>
                      <tr>
                        <td>
                          <a href="https://www.w3.org/WAI/WCAG22/Understanding/">Understanding WCAG 2.2</a>
                        </td>
                        <td>Plain-language intent, benefits, and examples per SC.</td>
                      </tr>
                      <tr>
                        <td>
                          <a href="https://www.w3.org/WAI/WCAG22/Techniques/">Techniques & failures</a>
                        </td>
                        <td>Sufficient techniques and documented common failures.</td>
                      </tr>
                      <tr>
                        <td>
                          <a href="https://www.w3.org/WAI/test-evaluate/">WAI test & evaluate</a>
                        </td>
                        <td>Evaluation process, involving users with disabilities.</td>
                      </tr>
                    </tbody>
                  </table>
                </TableWrap>
                <h3 className="section-panel__title" style={{ marginTop: "1.25rem" }}>
                  Repeatable manual passes
                </h3>
                <ol className="registry-list" style={{ listStyle: "decimal" }}>
                  <li>
                    <strong>Keyboard sweep</strong> — Tab/Shift+Tab through every control; verify focus visible, order, no
                    trap, dialogs trap focus correctly, Escape closes, 2.4.11 overlap with sticky layers (record video).
                  </li>
                  <li>
                    <strong>Screen reader spot check</strong> — Landmarks list, form labels, errors tied to fields, live
                    regions for status (4.1.3).
                  </li>
                  <li>
                    <strong>Zoom & reflow</strong> — 200% text; 320px width; apply text-spacing bookmarklet or user
                    stylesheet where you use 1.4.12.
                  </li>
                  <li>
                    <strong>Media</strong> — Every video/audio: captions, controls, autoplay policy (1.4.2, 2.2.2, 1.2.x as
                    applicable).
                  </li>
                  <li>
                    <strong>Color & non-text contrast</strong> — States (focus/hover/error) at 3:1 for UI/graphical objects
                    where required (1.4.11); color not sole cue (1.4.1) by design review.
                  </li>
                  <li>
                    <strong>Forms & legal flows</strong> — Error identification/suggestions, legal/financial confirmations
                    (3.3.x, 3.3.4), authentication (3.3.8), redundant entry across steps (3.3.7).
                  </li>
                  <li>
                    <strong>Site set consistency</strong> — Same nav order and component labels across templates (3.2.3,
                    3.2.4), help entry points order (3.2.6).
                  </li>
                  <li>
                    <strong>Pointer & motion</strong> — Drag alternatives (2.5.7), target size or spacing (2.5.8), motion
                    actuation off path (2.5.4), reduced motion (2.3.3 AAA but good practice).
                  </li>
                  <li>
                    <strong>Flashing</strong> — If video/animation/marketing: check against general flash thresholds
                    (2.3.1); use analysis tooling if content is complex.
                  </li>
                </ol>
              </>
            ),
          },
          {
            id: "registry",
            label: "Registry",
            badge: aaCriteria.length,
            panel: (
              <>
                <h3 className="section-panel__title">WCAG 2.2 new at AA (or A)</h3>
                <p className="muted">
                  These were added in 2.2; your scanner emits explicit review stubs for them (first viewport).
                </p>
                <ul className="registry-list">
                  {newAa.map((r) => (
                    <li key={r.id}>
                      <strong>{r.id}</strong> ({r.level}) — {r.name}: {r.officialSummary}
                    </li>
                  ))}
                </ul>
                <h3 className="section-panel__title">Full A + AA registry</h3>
                <p className="muted">
                  “Automation” column comes from the project registry. Every row still deserves a conscious pass/fail/NA
                  decision for your scope.
                </p>
                <p className="muted-sm">
                  Normative wording:{" "}
                  <a href="https://www.w3.org/TR/2024/REC-WCAG22-20241212/">W3C WCAG 2.2 Recommendation</a> (12 December
                  2024). Summary / UX columns are informative; resolve disputes with Understanding and How to Meet docs.
                </p>
                <div className="guide-table-wrap">
                  <table className="manual-coverage-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Lvl</th>
                        <th>Name</th>
                        <th>Summary</th>
                        <th>UX focus</th>
                        <th>Automation</th>
                        <th>Verify</th>
                      </tr>
                    </thead>
                    <tbody>
                      {aaCriteria.map((r) => (
                        <tr key={r.id}>
                          <td>
                            <a href={wcagUnderstandingUrl(r.name)} target="_blank" rel="noreferrer">
                              {r.id}
                            </a>
                          </td>
                          <td>{r.level}</td>
                          <td>{r.name}</td>
                          <td className="manual-coverage-table__summary">{r.officialSummary}</td>
                          <td>
                            <ul className="manual-ux-list">
                              {r.uxEvaluationFocus.map((line) => (
                                <li key={line}>{line}</li>
                              ))}
                            </ul>
                          </td>
                          <td>{r.automationLevel}</td>
                          <td>{verifyHint(r)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="muted-sm">
                  Understanding URLs follow WAI patterns; if a link fails, open the SC from{" "}
                  <a href={wcagHowToMeetQuickRefUrl()}>How to Meet WCAG 2.2 (Quick Reference)</a> (filter Level A &amp;
                  AA).
                </p>
                <h3 className="section-panel__title">Level AAA (optional)</h3>
                <p className="muted">
                  AAA is typically claimed only for subsets of content. When policy requires AAA, use the same evidence
                  standards as A/AA.
                </p>
                <div className="guide-table-wrap">
                  <table className="manual-coverage-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Name</th>
                        <th>Summary</th>
                        <th>UX focus</th>
                        <th>Automation</th>
                        <th>Verify</th>
                      </tr>
                    </thead>
                    <tbody>
                      {aaaCriteria.map((r) => (
                        <tr key={r.id}>
                          <td>
                            <a href={wcagUnderstandingUrl(r.name)} target="_blank" rel="noreferrer">
                              {r.id}
                            </a>
                          </td>
                          <td>{r.name}</td>
                          <td className="manual-coverage-table__summary">{r.officialSummary}</td>
                          <td>
                            <ul className="manual-ux-list">
                              {r.uxEvaluationFocus.map((line) => (
                                <li key={line}>{line}</li>
                              ))}
                            </ul>
                          </td>
                          <td>{r.automationLevel}</td>
                          <td>{verifyHint(r)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ),
          },
        ]}
      />
    </PageShell>
  );
}
