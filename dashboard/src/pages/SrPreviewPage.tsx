import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { PageShell } from "../components/PageShell.js";
import { ErrorAlert } from "../components/ErrorAlert.js";
import { EmptyState } from "../components/EmptyState.js";
import { Button, Field, Input, PageTabs } from "../components/ui/index.js";
import { useAuth } from "../context/AuthContext.js";
import { apiGet, apiSend } from "../lib/api.js";
import {
  buildReadAllQueue,
  speakReadAll,
  speakText,
  stopSpeaking,
  type SpeakReadAllHandle,
  type SrPreviewAnnouncement,
  type SrPreviewNode,
  type SrPreviewResult,
} from "../lib/sr-preview.js";

function TreeRows({
  nodes,
  nested,
  speakingId,
}: {
  nodes: SrPreviewNode[];
  nested: boolean;
  speakingId: string | null;
}) {
  return (
    <ul className={`sr-tree${nested ? " sr-tree--nested" : ""}`} role="list">
      {nodes.map((n) => {
        const speaking = speakingId === n.id;
        return (
          <li
            key={n.id}
            className="sr-tree__item"
            style={nested ? undefined : { paddingLeft: `${Math.min(n.depth, 12) * 0.75}rem` }}
            data-sr-node-id={n.id}
          >
            <div
              className={`sr-tree__row${n.emptyName ? " sr-tree__row--flag" : ""}${
                speaking ? " sr-tree__row--speaking" : ""
              }`}
            >
              <span className="sr-tree__role">{n.role}</span>
              <span className="sr-tree__name">{n.name.trim() ? n.name : "—"}</span>
              {n.value ? <span className="sr-tree__value muted-sm">value: {n.value}</span> : null}
              {n.states.length ? (
                <span className="sr-tree__states muted-sm">{n.states.join(" · ")}</span>
              ) : null}
              {n.emptyName ? (
                <span className="sr-badge sr-badge--empty" title="Interactive role with empty accessible name">
                  Empty name
                </span>
              ) : null}
            </div>
            {nested && n.children?.length ? (
              <TreeRows nodes={n.children} nested speakingId={speakingId} />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function SrPreviewPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [url, setUrl] = useState(params.get("url") || "https://example.com");
  const [jobId, setJobId] = useState(params.get("jobId") || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [preview, setPreview] = useState<SrPreviewResult | null>(null);
  const [viewMode, setViewMode] = useState<"flat" | "nested">("flat");
  const [stepIndex, setStepIndex] = useState(0);
  const [tab, setTab] = useState("tree");
  const [readingAll, setReadingAll] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const readAllRef = useRef<SpeakReadAllHandle | null>(null);
  const treePanelRef = useRef<HTMLDivElement | null>(null);
  const canGenerate = can("scan:create");
  const canLoadScan = can("report:read");

  const announcements = preview?.announcements ?? [];
  const current: SrPreviewAnnouncement | undefined = announcements[stepIndex];

  const readAllQueue = useMemo(
    () => (preview ? buildReadAllQueue(preview.flat) : []),
    [preview]
  );

  const stopReadAll = useCallback(() => {
    readAllRef.current?.stop();
    readAllRef.current = null;
    setReadingAll(false);
    setSpeakingId(null);
    stopSpeaking();
  }, []);

  const syncQuery = useCallback(
    (next: { url?: string; jobId?: string }) => {
      const sp = new URLSearchParams();
      const u = next.url ?? url;
      const j = next.jobId ?? jobId;
      if (u) sp.set("url", u);
      if (j) sp.set("jobId", j);
      setParams(sp, { replace: true });
    },
    [url, jobId, setParams]
  );

  const loadFromScan = useCallback(async () => {
    if (!jobId.trim()) {
      setErr("Enter a scan job id to load stored accessibility tree evidence.");
      return;
    }
    setBusy(true);
    setErr(null);
    stopReadAll();
    try {
      const data = await apiGet<SrPreviewResult>(
        `/api/v1/scans/${encodeURIComponent(jobId.trim())}/sr-preview`
      );
      setPreview(data);
      setStepIndex(0);
      setTab("tree");
      if (data.finalUrl) setUrl(data.finalUrl);
      syncQuery({ url: data.finalUrl || url, jobId: jobId.trim() });
    } catch (e) {
      setPreview(null);
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [jobId, syncQuery, url, stopReadAll]);

  const generate = useCallback(
    async (forceLive: boolean) => {
      if (!url.trim()) {
        setErr("Enter a page URL to generate a preview.");
        return;
      }
      setBusy(true);
      setErr(null);
      stopReadAll();
      try {
        const data = await apiSend<SrPreviewResult>("POST", "/api/v1/sr-preview", {
          url: url.trim(),
          scanJobId: jobId.trim() || undefined,
          forceLive,
        });
        setPreview(data);
        setStepIndex(0);
        setTab("tree");
        if (data.finalUrl) setUrl(data.finalUrl);
        syncQuery({ url: data.finalUrl || url, jobId: jobId.trim() });
      } catch (e) {
        setPreview(null);
        setErr(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [url, jobId, syncQuery, stopReadAll]
  );

  useEffect(() => {
    const autoJob = params.get("jobId");
    if (autoJob && canLoadScan && !preview && !busy) {
      void loadFromScan();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot hydrate from query
  }, []);

  useEffect(() => () => stopReadAll(), [stopReadAll]);

  useEffect(() => {
    if (!speakingId || !treePanelRef.current) return;
    const el = treePanelRef.current.querySelector(`[data-sr-node-id="${CSS.escape(speakingId)}"]`);
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [speakingId]);

  const startReadAll = useCallback(() => {
    if (!readAllQueue.length) return;
    stopSpeaking();
    readAllRef.current?.stop();
    setTab("tree");
    setReadingAll(true);
    setSpeakingId(null);
    readAllRef.current = speakReadAll(readAllQueue, {
      onUtteranceStart: (item) => setSpeakingId(item.id),
      onComplete: () => {
        readAllRef.current = null;
        setReadingAll(false);
        setSpeakingId(null);
      },
    });
  }, [readAllQueue]);

  const toggleReadAll = useCallback(() => {
    if (readingAll) stopReadAll();
    else startReadAll();
  }, [readingAll, startReadAll, stopReadAll]);

  const speakCurrentNode = useCallback(() => {
    if (!current) return;
    stopReadAll();
    speakText(current.spoken);
  }, [current, stopReadAll]);

  const outlineHeadings = useMemo(
    () => (preview?.outline ?? []).filter((o) => o.kind === "heading"),
    [preview]
  );
  const outlineLandmarks = useMemo(
    () => (preview?.outline ?? []).filter((o) => o.kind === "landmark"),
    [preview]
  );

  const speechSupported =
    typeof window !== "undefined" && typeof window.speechSynthesis !== "undefined";

  return (
    <PageShell
      background="terminal-grid"
      title="Screen reader preview"
      description={
        <>
          Browse role · name · value from the accessibility tree — useful for training and catching unnamed
          controls. This is <strong>not</strong> a full NVDA / VoiceOver / JAWS replacement; use a real screen
          reader in normal Chrome, Edge, or Safari for critical flows.
        </>
      }
      eyebrow="Accessibility tooling"
    >
      <div className="callout" role="note">
        <strong>How to use with real AT.</strong> Keep using NVDA (Windows), VoiceOver (macOS/iOS), or Narrator
        on a normal browser window. This preview reads the same accessibility tree engines use; it does not
        emulate braille, verbosity settings, or application-mode quirks. Prefer stored scan evidence when
        available; otherwise <em>Generate preview</em> runs a light Playwright snapshot for one URL (no Guidepup
        / NVDA on the server).
      </div>

      <div className="card sr-preview-form">
        <div className="card__body sr-preview-form__fields">
          <Field label="Page URL" htmlFor="sr-preview-url">
            <Input
              id="sr-preview-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/page"
              autoComplete="url"
              disabled={busy}
            />
          </Field>
          <Field
            label="Scan job id (optional — reuse stored tree)"
            htmlFor="sr-preview-job"
            hint="Completed scans store a truncated accessibility tree sample on the report."
          >
            <Input
              id="sr-preview-job"
              value={jobId}
              onChange={(e) => setJobId(e.target.value)}
              placeholder="clx…"
              disabled={busy}
              spellCheck={false}
            />
          </Field>
          <div className="sr-preview-actions">
            {canLoadScan ? (
              <Button type="button" variant="secondary" disabled={busy || !jobId.trim()} onClick={() => void loadFromScan()}>
                Load from scan
              </Button>
            ) : null}
            {canGenerate ? (
              <>
                <Button type="button" variant="primary" disabled={busy || !url.trim()} onClick={() => void generate(false)}>
                  {busy ? "Working…" : "Generate preview"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy || !url.trim()}
                  onClick={() => void generate(true)}
                  title="Ignore stored evidence and capture a fresh Playwright snapshot"
                >
                  Force live snapshot
                </Button>
              </>
            ) : null}
          </div>
          {!canGenerate && !canLoadScan ? (
            <p className="muted-sm">You need scan or report permissions to use this tool.</p>
          ) : null}
        </div>
      </div>

      {err ? <ErrorAlert>{err}</ErrorAlert> : null}

      {preview ? (
        <>
          <div className="sr-preview-meta muted-sm">
            <span>
              Source:{" "}
              <strong>{preview.source === "stored-evidence" ? "Stored scan evidence" : "Live Playwright snapshot"}</strong>
            </span>
            <span aria-hidden>·</span>
            <span>{preview.nodeCount} nodes</span>
            <span aria-hidden>·</span>
            <span>
              {preview.emptyNameCount} empty-name flag{preview.emptyNameCount === 1 ? "" : "s"}
            </span>
            {preview.truncated ? (
              <>
                <span aria-hidden>·</span>
                <span title="Accessibility tree hit the preview node cap">Truncated (node cap)</span>
              </>
            ) : null}
            <span aria-hidden>·</span>
            <a href={preview.finalUrl} target="_blank" rel="noreferrer">
              {preview.finalUrl}
            </a>
          </div>
          <p className="muted-sm">{preview.disclaimer}</p>

          <div className="sr-preview-actions" style={{ margin: "0.75rem 0" }}>
            <Button
              type="button"
              variant={readingAll ? "secondary" : "primary"}
              disabled={!speechSupported || (!readingAll && readAllQueue.length === 0)}
              onClick={toggleReadAll}
              title={
                readingAll
                  ? "Stop continuous Web Speech reading"
                  : "Walk the accessibility tree in order and speak continuously (approximation — not NVDA/VoiceOver)"
              }
              aria-pressed={readingAll}
            >
              {readingAll ? "Stop" : "Read all"}
            </Button>
            {readingAll ? (
              <span className="muted-sm" aria-live="polite">
                Reading tree… ({readAllQueue.length} announcements)
              </span>
            ) : (
              <span className="muted-sm">
                {speechSupported
                  ? `Read all speaks ~${readAllQueue.length} meaningful nodes via Web Speech (not NVDA/VO).`
                  : "Web Speech API not available in this browser."}
              </span>
            )}
          </div>

          <PageTabs
            aria-label="Screen reader preview views"
            value={tab}
            onValueChange={setTab}
            tabs={[
              {
                id: "tree",
                label: "Tree",
                badge: preview.emptyNameCount || undefined,
                panel: (
                  <>
                    <div className="sr-preview-actions" style={{ marginBottom: "0.75rem" }}>
                      <Button
                        type="button"
                        variant={viewMode === "flat" ? "primary" : "ghost"}
                        onClick={() => setViewMode("flat")}
                      >
                        Flat list
                      </Button>
                      <Button
                        type="button"
                        variant={viewMode === "nested" ? "primary" : "ghost"}
                        onClick={() => setViewMode("nested")}
                      >
                        Nested
                      </Button>
                    </div>
                    <div className="sr-tree-panel" ref={treePanelRef}>
                      {viewMode === "nested" ? (
                        <TreeRows nodes={preview.tree} nested speakingId={speakingId} />
                      ) : (
                        <TreeRows nodes={preview.flat} nested={false} speakingId={speakingId} />
                      )}
                    </div>
                  </>
                ),
              },
              {
                id: "outline",
                label: "Heading / landmark outline",
                badge: preview.outline.length || undefined,
                panel: (
                  <div className="sr-outline">
                    <section aria-labelledby="sr-landmarks-h">
                      <h3 id="sr-landmarks-h" className="sr-outline__h">
                        Landmarks
                      </h3>
                      {outlineLandmarks.length ? (
                        <ol className="sr-outline__list">
                          {outlineLandmarks.map((o) => (
                            <li key={o.id}>
                              <span className="sr-tree__role">{o.role}</span>{" "}
                              <span>{o.name.trim() || "(unnamed region)"}</span>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="muted-sm">No landmark roles in this tree sample.</p>
                      )}
                    </section>
                    <section aria-labelledby="sr-headings-h">
                      <h3 id="sr-headings-h" className="sr-outline__h">
                        Headings
                      </h3>
                      {outlineHeadings.length ? (
                        <ol className="sr-outline__list">
                          {outlineHeadings.map((o) => (
                            <li
                              key={o.id}
                              style={{ paddingLeft: `${Math.max(0, (o.level ?? 1) - 1) * 0.85}rem` }}
                              className={o.emptyName ? "sr-tree__row--flag" : undefined}
                            >
                              <span className="sr-tree__role">h{o.level ?? "?"}</span>{" "}
                              <span>{o.name.trim() || "—"}</span>
                              {o.emptyName ? <span className="sr-badge sr-badge--empty">Empty name</span> : null}
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="muted-sm">No heading roles in this tree sample.</p>
                      )}
                    </section>
                  </div>
                ),
              },
              {
                id: "step",
                label: "Step through",
                badge: announcements.length || undefined,
                panel: (
                  <div className="sr-step">
                    {announcements.length === 0 ? (
                      <EmptyState title="Nothing to step through" description="No focusable / announced nodes in this sample." />
                    ) : (
                      <>
                        <p className="muted-sm">
                          Step {stepIndex + 1} of {announcements.length}
                          {current?.emptyName ? " · flagged empty name" : ""}
                        </p>
                        <div
                          className={`sr-step__announce${current?.emptyName ? " sr-step__announce--flag" : ""}`}
                          aria-live="polite"
                        >
                          {current?.spoken ?? "—"}
                        </div>
                        <div className="sr-preview-actions">
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={stepIndex <= 0 || readingAll}
                            onClick={() => {
                              stopSpeaking();
                              setStepIndex((i) => Math.max(0, i - 1));
                            }}
                          >
                            Previous
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={stepIndex >= announcements.length - 1 || readingAll}
                            onClick={() => {
                              stopSpeaking();
                              setStepIndex((i) => Math.min(announcements.length - 1, i + 1));
                            }}
                          >
                            Next
                          </Button>
                          <Button
                            type="button"
                            variant="primary"
                            disabled={!current || readingAll || !speechSupported}
                            onClick={speakCurrentNode}
                            title="Speak with the browser Web Speech API"
                          >
                            Speak
                          </Button>
                          <Button
                            type="button"
                            variant={readingAll ? "secondary" : "ghost"}
                            disabled={!speechSupported || (!readingAll && readAllQueue.length === 0)}
                            onClick={toggleReadAll}
                            title="Walk the full tree in order (approximation — not NVDA/VoiceOver)"
                            aria-pressed={readingAll}
                          >
                            {readingAll ? "Stop" : "Read all"}
                          </Button>
                          {!readingAll ? (
                            <Button type="button" variant="ghost" onClick={() => stopSpeaking()}>
                              Stop
                            </Button>
                          ) : null}
                        </div>
                        <p className="muted-sm">
                          Speak / Read all use your browser’s Web Speech API (optional). This is an approximation of
                          screen reader output — not NVDA or VoiceOver speech-engine fidelity.
                        </p>
                      </>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </>
      ) : !busy && !err ? (
        <EmptyState
          title="No preview loaded"
          description="Load accessibility tree evidence from a completed scan job, or generate a light live snapshot for one URL."
        />
      ) : null}

      <p className="muted-sm" style={{ marginTop: "1.5rem" }}>
        Related: <Link to="/manual-aa">Manual AA guide</Link>
        {can("website:manage") || can("scan:read_all") ? (
          <>
            {" · "}
            <Link to="/">Overview scanner</Link>
          </>
        ) : (
          <>
            {" · "}
            <Link to="/sales">Sales scan</Link>
          </>
        )}
      </p>
    </PageShell>
  );
}
