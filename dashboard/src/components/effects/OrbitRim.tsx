import { useEffect, useRef } from "react";
import { cn } from "../../lib/utils.js";

export type OrbitRimTone = "running" | "complete" | "error";

type OrbitRimProps = {
  className?: string;
  /** Visual tone for stroke colors (CSS hooks). */
  tone?: OrbitRimTone;
};

/**
 * Full-perimeter scan orbit via SVG stroke-dashoffset.
 * Avoids CSS mask-composite / conic ring clipping that drops the left edge in Chromium.
 *
 * Dash lengths are derived from getTotalLength() so the head travels the entire
 * rounded-rect perimeter (CSS unitless dash + pathLength is unreliable in Chromium).
 */
export function OrbitRim({ className, tone = "running" }: OrbitRimProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const trailRef = useRef<SVGRectElement>(null);
  const headRef = useRef<SVGRectElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    const trail = trailRef.current;
    const head = headRef.current;
    if (!svg || !trail || !head) return;
    const parent = svg.parentElement;
    if (!parent) return;

    const sync = () => {
      const { width, height } = parent.getBoundingClientRect();
      if (width < 2 || height < 2) return;
      const stroke = 3;
      const inset = stroke / 2;
      const radiusRaw = parseFloat(getComputedStyle(parent).borderRadius) || 16;
      const rx = Math.max(0, Math.min(radiusRaw - inset, (width - stroke) / 2, (height - stroke) / 2));
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
      for (const el of [trail, head]) {
        el.setAttribute("x", String(inset));
        el.setAttribute("y", String(inset));
        el.setAttribute("width", String(Math.max(0, width - stroke)));
        el.setAttribute("height", String(Math.max(0, height - stroke)));
        el.setAttribute("rx", String(rx));
        el.setAttribute("ry", String(rx));
      }

      /* Real path length in user units — drive dasharray/offset from this */
      const len = head.getTotalLength();
      if (!(len > 0)) return;
      svg.style.setProperty("--orbit-len", String(len));
      trail.style.strokeDasharray = `${len * 0.28} ${len * 0.72}`;
      head.style.strokeDasharray = `${len * 0.12} ${len * 0.88}`;
    };

    const ro = new ResizeObserver(sync);
    ro.observe(parent);
    sync();
    return () => ro.disconnect();
  }, []);

  return (
    <svg
      ref={svgRef}
      className={cn("orbit-rim", tone !== "running" && `orbit-rim--${tone}`, className)}
      aria-hidden
    >
      <rect ref={trailRef} className="orbit-rim__trail" />
      <rect ref={headRef} className="orbit-rim__head" />
    </svg>
  );
}
