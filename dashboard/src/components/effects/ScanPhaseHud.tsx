import { useScanStatus } from "../../context/ScanStatusContext.js";

const STEPS = [
  { key: "crawl", label: "Crawl" },
  { key: "navigate", label: "Navigate" },
  { key: "viewport", label: "Viewport" },
  { key: "axe", label: "Axe" },
  { key: "custom", label: "Custom" },
  { key: "reflow", label: "Reflow" },
] as const;

function stepIndex(phase: string | null): number {
  if (!phase) return 0;
  const p = phase.toLowerCase();
  const i = STEPS.findIndex((s) => p.includes(s.key));
  return i >= 0 ? i : 0;
}

/** Multi-step loader HUD (Aceternity Multi Step Loader–inspired). */
export function ScanPhaseHud() {
  const { active, phase, message } = useScanStatus();
  if (!active) return null;

  const current = stepIndex(phase);
  const label = phase ? phase.replace(/_/g, " ") : "starting";

  return (
    <div className="scan-hud" role="status" aria-live="polite" aria-busy="true">
      <p className="scan-hud__title">Scanner running</p>
      <p className="scan-hud__phase">{label}</p>
      {message ? <p className="scan-hud__msg">{message}</p> : null}
      <ol className="scan-hud__steps">
        {STEPS.map((s, i) => (
          <li
            key={s.key}
            className={
              i < current ? "scan-hud__step scan-hud__step--done" : i === current ? "scan-hud__step scan-hud__step--on" : "scan-hud__step"
            }
          >
            <span className="scan-hud__dot" aria-hidden />
            {s.label}
          </li>
        ))}
      </ol>
      <div className="scan-hud__pulse" aria-hidden>
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}
