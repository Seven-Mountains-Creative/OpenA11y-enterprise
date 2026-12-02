import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { useScanStatus } from "../../context/ScanStatusContext.js";
import { formatScanPhaseLabel, SCAN_PHASE_STEPS, scanPhaseStepIndex } from "../../lib/scan-phases.js";
import { motionEnabled } from "../../motion/theme.js";

/** Compact secondary chip while a job runs (theater is primary for rescan). */
export function ScanPhaseHud() {
  const { active, phase, message } = useScanStatus();
  const rootRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!active || !motionEnabled()) return;
    const root = rootRef.current;
    if (!root) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        root,
        { autoAlpha: 0, y: 12, filter: "blur(6px)" },
        { autoAlpha: 1, y: 0, filter: "blur(0px)", duration: 0.45, ease: "power2.out" }
      );
      gsap.to(root.querySelectorAll(".scan-hud__pulse span"), {
        scale: 1.35,
        opacity: 0.35,
        duration: 0.9,
        stagger: 0.18,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });
      gsap.to(root.querySelector(".scan-hud__beam"), {
        backgroundPosition: "200% 0",
        duration: 2.4,
        repeat: -1,
        ease: "none",
      });
    }, root);
    return () => ctx.revert();
  }, [active]);

  if (!active) return null;

  const current = scanPhaseStepIndex(phase);
  const label = formatScanPhaseLabel(phase);

  return (
    <div ref={rootRef} className="scan-hud" role="status" aria-live="polite" aria-busy="true">
      <div className="scan-hud__beam" aria-hidden />
      <p className="scan-hud__title">Scan running</p>
      <p className="scan-hud__phase">{label}</p>
      {message ? <p className="scan-hud__msg">{message}</p> : null}
      <ol className="scan-hud__steps" aria-label="Scan progress">
        {SCAN_PHASE_STEPS.map((s, i) => (
          <li
            key={s.key}
            className={
              i < current
                ? "scan-hud__step scan-hud__step--done"
                : i === current
                  ? "scan-hud__step scan-hud__step--on"
                  : "scan-hud__step"
            }
            title={s.label}
          >
            <span className="scan-hud__dot" aria-hidden />
            <span className="visually-hidden">{s.label}</span>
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
