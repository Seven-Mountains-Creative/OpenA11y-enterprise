import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { BRAND, ORG } from "../../brand.js";
import { formatScanPhaseLabel, SCAN_PHASE_STEPS, scanPhaseStepIndex } from "../../lib/scan-phases.js";
import { motionEnabled } from "../../motion/theme.js";
import { OrbitRim } from "../effects/OrbitRim.js";
import { ScanActivityLog, type LogEntry } from "../ScanActivityLog.js";
import { Button } from "../ui/index.js";
import { ScanLensStage } from "./ScanLensStage.js";

gsap.registerPlugin(useGSAP);

export type ScanTheaterStatus = "running" | "complete" | "error";

export type ScanTheaterModalProps = {
  open: boolean;
  status: ScanTheaterStatus;
  websiteUrl?: string | null;
  businessName?: string | null;
  phase: string | null;
  message: string | null;
  logs: LogEntry[];
  error?: string | null;
  /** Close / minimize theater (scan may continue; chip stays secondary). */
  onClose: () => void;
  /**
   * Called automatically when status becomes complete (results popup).
   * Optional secondary "Open results" remains if the user dismissed early.
   */
  onViewResults?: () => void;
  /** Delay before auto-opening results after complete (ms). */
  autoOpenResultsDelayMs?: number;
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Full-panel scan theater for Rescan (and similar long jobs).
 * Focus trap + Escape; GSAP entrance when motion allowed; solid panel when reduced-motion.
 */
export function ScanTheaterModal({
  open,
  status,
  websiteUrl,
  businessName,
  phase,
  message,
  logs,
  error,
  onClose,
  onViewResults,
  autoOpenResultsDelayMs = 520,
}: ScanTheaterModalProps) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const resultsBtnRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);
  const autoOpenedRef = useRef(false);

  const current = scanPhaseStepIndex(phase);
  const phaseLabel = formatScanPhaseLabel(phase);
  const heading =
    status === "complete"
      ? "Scan complete"
      : status === "error"
        ? "Scan stopped"
        : "Scanning site";

  useEffect(() => {
    if (!open) {
      autoOpenedRef.current = false;
      return;
    }
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    document.documentElement.classList.add("scan-theater-open");
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusFirst = () => {
      closeBtnRef.current?.focus();
    };
    const t = window.setTimeout(focusFirst, 30);

    return () => {
      window.clearTimeout(t);
      document.documentElement.classList.remove("scan-theater-open");
      document.body.style.overflow = prevOverflow;
      restoreFocusRef.current?.focus?.();
    };
  }, [open]);

  /* Auto-open results when the scan finishes — View results is fallback only. */
  useEffect(() => {
    if (!open || status !== "complete" || !onViewResults || autoOpenedRef.current) return;
    const delay = motionEnabled() ? autoOpenResultsDelayMs : 0;
    const t = window.setTimeout(() => {
      autoOpenedRef.current = true;
      onViewResults();
    }, delay);
    return () => window.clearTimeout(t);
  }, [open, status, onViewResults, autoOpenResultsDelayMs]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true"
      );
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ block: "nearest", behavior: motionEnabled() ? "smooth" : "auto" });
  }, [logs.length, message, phase]);

  useGSAP(
    () => {
      if (!open || !motionEnabled() || !panelRef.current) return;
      const panel = panelRef.current;
      const shell = panel.closest(".scan-theater__shell") ?? panel;
      const orbit = shell.querySelector(".orbit-rim");
      const steps = panel.querySelectorAll(".scan-theater__step");
      /* No filter on shell — filter creates a containing block and fights backdrop/orbit compositing */
      gsap.fromTo(
        shell,
        { autoAlpha: 0, y: 28, scale: 0.97 },
        { autoAlpha: 1, y: 0, scale: 1, duration: 0.45, ease: "power3.out", clearProps: "transform" }
      );
      if (orbit) {
        gsap.fromTo(
          orbit,
          { autoAlpha: 0 },
          { autoAlpha: 1, duration: 0.5, ease: "power2.out" }
        );
      }
      gsap.from(steps, { opacity: 0, y: 8, stagger: 0.04, duration: 0.35, delay: 0.15, ease: "power2.out" });
    },
    { dependencies: [open], scope: dialogRef, revertOnUpdate: true }
  );

  useLayoutEffect(() => {
    if (!open || status !== "complete" || !motionEnabled() || !panelRef.current) return;
    const burst = panelRef.current.querySelector(".scan-theater__burst");
    if (!burst) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        burst,
        { scale: 0.6, autoAlpha: 0 },
        { scale: 1, autoAlpha: 1, duration: 0.45, ease: "back.out(1.6)" }
      );
    }, panelRef);
    return () => ctx.revert();
  }, [open, status]);

  if (!open || typeof document === "undefined") return null;

  const subtitle =
    businessName && websiteUrl
      ? `${businessName} · ${websiteUrl}`
      : websiteUrl || businessName || "Same prospect — new job, history kept";

  return createPortal(
    <div
      ref={dialogRef}
      className={`scan-theater${status === "complete" ? " scan-theater--complete" : ""}${
        status === "error" ? " scan-theater--error" : ""
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
    >
      <button
        type="button"
        className="scan-theater__backdrop"
        aria-label={status === "running" ? "Minimize scan theater" : "Close scan theater"}
        onClick={onClose}
      />
      <div className="scan-theater__shell">
        {/* Perimeter orbit — SVG stroke travels full rounded-rect including left edge */}
        <OrbitRim
          className="scan-theater__orbit"
          tone={status === "complete" ? "complete" : status === "error" ? "error" : "running"}
        />
        <div ref={panelRef} className="scan-theater__panel" tabIndex={-1}>
          <header className="scan-theater__head">
            <div className="scan-theater__brand">
              <img
                className="scan-theater__mark"
                src={ORG.logos.markGreen}
                alt=""
                width={36}
                height={36}
                decoding="async"
              />
              <div>
                <p className="scan-theater__eyebrow">
                  {ORG.short} · {BRAND.short}
                </p>
                <h2 id={titleId} className="scan-theater__title">
                  {heading}
                </h2>
              </div>
            </div>
            <Button
              ref={closeBtnRef}
              type="button"
              variant="ghost"
              className="scan-theater__close"
              onClick={onClose}
            >
              {status === "running" ? "Minimize" : "Close"}
            </Button>
          </header>

          <p id={descId} className="scan-theater__subtitle muted">
            {subtitle}
          </p>

          <ScanLensStage status={status} stepIndex={current} phaseLabel={phaseLabel} />

          {status === "running" ? (
            <>
              <p className="scan-theater__phase" aria-live="polite">
                <span className="scan-theater__phase-label">{phaseLabel}</span>
                {message ? <span className="scan-theater__phase-msg">{message}</span> : null}
              </p>
              <ol className="scan-theater__track" aria-label="Scan phases">
                {SCAN_PHASE_STEPS.map((s, i) => (
                  <li
                    key={s.key}
                    className={
                      i < current
                        ? "scan-theater__track-step scan-theater__track-step--done"
                        : i === current
                          ? "scan-theater__track-step scan-theater__track-step--on"
                          : "scan-theater__track-step"
                    }
                  >
                    <span className="scan-theater__track-pip" aria-hidden />
                    <span className="scan-theater__track-label">{s.label}</span>
                  </li>
                ))}
              </ol>
            </>
          ) : null}

          {status === "complete" ? (
            <div className="scan-theater__burst" role="status">
              <p className="scan-theater__burst-title">Results are ready</p>
              <p className="muted-sm" style={{ margin: 0 }}>
                Opening your brief next. Earlier scans stay in history.
              </p>
            </div>
          ) : null}

          {status === "error" && error ? (
            <p className="err-text" role="alert">
              {error}
            </p>
          ) : null}

          <div className="scan-theater__log">
            <ScanActivityLog entries={logs} />
            <div ref={logEndRef} />
          </div>

          <footer className="scan-theater__foot">
            {status === "running" ? (
              <p className="muted-sm" style={{ margin: 0 }}>
                Stay with this theater, or Minimize to keep the corner chip as a secondary indicator.
              </p>
            ) : null}
            {status === "complete" ? (
              <>
                <p className="muted-sm" style={{ margin: 0 }}>
                  Opening results…
                </p>
                {onViewResults ? (
                  <Button
                    ref={resultsBtnRef}
                    type="button"
                    variant="ghost"
                    onClick={onViewResults}
                  >
                    Open results
                  </Button>
                ) : null}
              </>
            ) : null}
            {status === "error" ? (
              <Button type="button" variant="secondary" onClick={onClose}>
                Dismiss
              </Button>
            ) : null}
          </footer>
        </div>
      </div>
    </div>,
    document.body
  );
}
