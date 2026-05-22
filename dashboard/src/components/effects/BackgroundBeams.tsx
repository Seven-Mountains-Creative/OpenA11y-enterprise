import { useEffect, useRef } from "react";
import gsap from "gsap";
import { motionEnabled } from "../../motion/theme.js";

/** SVG beam paths (Background Beams–style) — idle drift, faster when scanning. */
export function BackgroundBeams({ active }: { active: boolean }) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!motionEnabled() || !svgRef.current) return;
    const paths = svgRef.current.querySelectorAll<SVGPathElement>(".fx-beam-path");
    const tweens = Array.from(paths).map((path, i) => {
      const len = path.getTotalLength();
      path.style.strokeDasharray = `${len}`;
      path.style.strokeDashoffset = `${len}`;
      return gsap.to(path, {
        strokeDashoffset: 0,
        duration: active ? 2.2 + i * 0.35 : 4.5 + i * 0.5,
        repeat: -1,
        yoyo: true,
        ease: "power1.inOut",
        delay: i * 0.4,
      });
    });
    return () => {
      tweens.forEach((t) => t.kill());
    };
  }, [active]);

  return (
    <svg
      ref={svgRef}
      className={`fx-beams ${active ? "fx-beams--active" : ""}`}
      viewBox="0 0 1200 800"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      <defs>
        <linearGradient id="beam-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="rgba(56,189,248,0)" />
          <stop offset="45%" stopColor="rgba(56,189,248,0.55)" />
          <stop offset="100%" stopColor="rgba(99,102,241,0)" />
        </linearGradient>
      </defs>
      <path
        className="fx-beam-path"
        d="M-80 120 C200 80, 400 200, 620 140 S1000 60, 1280 180"
        fill="none"
        stroke="url(#beam-grad)"
        strokeWidth="1.2"
      />
      <path
        className="fx-beam-path"
        d="M-60 420 C280 360, 520 520, 760 400 S1080 280, 1300 480"
        fill="none"
        stroke="url(#beam-grad)"
        strokeWidth="0.9"
      />
      <path
        className="fx-beam-path"
        d="M40 680 C320 620, 580 720, 840 640 S1140 560, 1280 700"
        fill="none"
        stroke="url(#beam-grad)"
        strokeWidth="0.7"
      />
    </svg>
  );
}
