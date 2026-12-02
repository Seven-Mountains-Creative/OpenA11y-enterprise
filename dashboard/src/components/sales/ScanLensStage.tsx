import { useId, useMemo, useRef } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { SCAN_PHASE_STEPS } from "../../lib/scan-phases.js";
import { motionEnabled } from "../../motion/theme.js";
import { cn } from "../../lib/utils.js";

gsap.registerPlugin(useGSAP);

export type ScanLensStatus = "running" | "complete" | "error";

export type ScanLensStageProps = {
  status: ScanLensStatus;
  /** 0-based index into SCAN_PHASE_STEPS */
  stepIndex: number;
  phaseLabel: string;
  className?: string;
};

/**
 * One visual idea for the scan theater: a circular lens over a page wireframe,
 * with a horizontal scan beam + progress ring. Transform/opacity only; reduced-motion stays static.
 */
export function ScanLensStage({ status, stepIndex, phaseLabel, className }: ScanLensStageProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/:/g, "");
  const gradId = `scan-lens-grad-${uid}`;
  const glowId = `scan-lens-glow-${uid}`;
  const clipId = `scan-lens-clip-${uid}`;

  const progress = useMemo(() => {
    if (status === "complete") return 1;
    if (status === "error") return Math.max(0.08, stepIndex / Math.max(1, SCAN_PHASE_STEPS.length - 1));
    const max = SCAN_PHASE_STEPS.length;
    return Math.min(0.96, (stepIndex + 0.35) / max);
  }, [status, stepIndex]);

  const circumference = 2 * Math.PI * 86;
  const dashOffset = circumference * (1 - progress);

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || !motionEnabled()) return;

      const beam = root.querySelector<SVGElement>(".scan-lens__beam");
      const lines = root.querySelectorAll(".scan-lens__line");
      const glow = root.querySelector(".scan-lens__beam-glow");
      const ring = root.querySelector(".scan-lens__progress");
      const check = root.querySelector(".scan-lens__check");

      const ctxTweens: gsap.core.Tween[] = [];

      if (status === "running" && beam) {
        ctxTweens.push(
          gsap.fromTo(
            beam,
            { y: -52 },
            { y: 52, duration: 2.1, ease: "sine.inOut", repeat: -1, yoyo: true }
          )
        );
      }

      if (status === "running" && glow) {
        ctxTweens.push(
          gsap.to(glow, {
            opacity: 0.85,
            duration: 0.55,
            yoyo: true,
            repeat: -1,
            ease: "sine.inOut",
          })
        );
      }

      if (status === "running" && lines.length) {
        ctxTweens.push(
          gsap.to(lines, {
            opacity: 0.95,
            duration: 0.85,
            stagger: { each: 0.12, repeat: -1, yoyo: true },
            ease: "sine.inOut",
          })
        );
      }

      if (status === "complete" && check) {
        gsap.fromTo(
          check,
          { scale: 0.7, opacity: 0 },
          { scale: 1, opacity: 1, duration: 0.5, ease: "back.out(1.6)", svgOrigin: "100 100" }
        );
      }

      if (ring) {
        gsap.to(ring, {
          strokeDashoffset: dashOffset,
          duration: status === "complete" ? 0.55 : 0.4,
          ease: "power2.out",
        });
      }

      return () => {
        ctxTweens.forEach((t) => t.kill());
      };
    },
    { dependencies: [status, stepIndex, dashOffset], scope: rootRef, revertOnUpdate: true }
  );

  const statusCopy =
    status === "complete" ? "Ready" : status === "error" ? "Stopped" : phaseLabel;

  const coreFill =
    status === "error" ? "#f87171" : status === "complete" ? "#4ade80" : "#c9b0e8";

  return (
    <div
      ref={rootRef}
      className={cn(
        "scan-lens",
        status === "complete" && "scan-lens--complete",
        status === "error" && "scan-lens--error",
        className
      )}
      aria-hidden
    >
      <svg className="scan-lens__svg" viewBox="0 0 200 200" focusable="false">
        <defs>
          <radialGradient id={gradId} cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="rgba(98, 64, 142, 0.22)" />
            <stop offset="55%" stopColor="rgba(20, 86, 41, 0.12)" />
            <stop offset="100%" stopColor="rgba(5, 8, 7, 0.02)" />
          </radialGradient>
          <linearGradient id={`${glowId}-beam`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="rgba(143, 212, 168, 0)" />
            <stop offset="50%" stopColor="rgba(201, 176, 232, 0.95)" />
            <stop offset="100%" stopColor="rgba(143, 212, 168, 0)" />
          </linearGradient>
          <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="1.2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <clipPath id={clipId}>
            <circle cx="100" cy="100" r="78" />
          </clipPath>
        </defs>

        <circle className="scan-lens__field" cx="100" cy="100" r="92" fill={`url(#${gradId})`} />
        <circle
          className="scan-lens__rim"
          cx="100"
          cy="100"
          r="88"
          fill="none"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="1.25"
        />

        <circle
          className="scan-lens__progress"
          cx="100"
          cy="100"
          r="86"
          fill="none"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 100 100)"
          filter={`url(#${glowId})`}
        />

        <g clipPath={`url(#${clipId})`}>
          {/* Soft page card */}
          <rect
            x="48"
            y="46"
            width="104"
            height="108"
            rx="8"
            fill="rgba(18, 26, 20, 0.92)"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="1.25"
          />
          {/* Browser chrome bar */}
          <rect x="48" y="46" width="104" height="18" rx="8" fill="rgba(98, 64, 142, 0.28)" />
          <rect x="48" y="56" width="104" height="8" fill="rgba(98, 64, 142, 0.28)" />
          <circle cx="58" cy="55" r="2.2" fill="rgba(248, 113, 113, 0.75)" />
          <circle cx="66" cy="55" r="2.2" fill="rgba(251, 191, 36, 0.75)" />
          <circle cx="74" cy="55" r="2.2" fill="rgba(74, 222, 128, 0.75)" />

          {/* Content lines — faux page layout */}
          <rect className="scan-lens__line" x="58" y="74" width="58" height="6" rx="2" fill="rgba(143, 212, 168, 0.55)" />
          <rect className="scan-lens__line" x="58" y="88" width="84" height="4" rx="2" fill="rgba(255,255,255,0.22)" />
          <rect className="scan-lens__line" x="58" y="98" width="76" height="4" rx="2" fill="rgba(255,255,255,0.18)" />
          <rect className="scan-lens__line" x="58" y="108" width="80" height="4" rx="2" fill="rgba(255,255,255,0.16)" />
          <rect className="scan-lens__line" x="58" y="122" width="36" height="18" rx="3" fill="rgba(98, 64, 142, 0.45)" />
          <rect className="scan-lens__line" x="100" y="122" width="36" height="18" rx="3" fill="rgba(20, 86, 41, 0.45)" />

          {/* Horizontal scan beam */}
          {status === "running" ? (
            <g className="scan-lens__beam">
              <rect
                className="scan-lens__beam-glow"
                x="50"
                y="96"
                width="100"
                height="10"
                fill="rgba(143, 212, 168, 0.16)"
                opacity={0.55}
              />
              <line
                x1="52"
                y1="100"
                x2="148"
                y2="100"
                stroke={`url(#${glowId}-beam)`}
                strokeWidth="2"
                strokeLinecap="round"
              />
            </g>
          ) : null}
        </g>

        {/* Center status pip */}
        <g className="scan-lens__check">
          <circle
            cx="100"
            cy="100"
            r="14"
            fill="rgba(5, 8, 7, 0.55)"
            stroke={coreFill}
            strokeWidth="1.5"
            opacity={status === "running" ? 0 : 1}
          />
          {status === "complete" ? (
            <path
              d="M93 100 L98 105 L109 92"
              fill="none"
              stroke="#8fd4a8"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
          {status === "error" ? (
            <path
              d="M94 94 L106 106 M106 94 L94 106"
              fill="none"
              stroke="#f87171"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          ) : null}
        </g>
      </svg>

      <p className="scan-lens__caption">
        <span className="scan-lens__caption-label">{statusCopy}</span>
        {status === "running" ? (
          <span className="scan-lens__caption-meta">
            Step {Math.min(stepIndex + 1, SCAN_PHASE_STEPS.length)} of {SCAN_PHASE_STEPS.length}
          </span>
        ) : null}
      </p>
    </div>
  );
}
