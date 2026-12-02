import { useEffect, useRef, useState } from "react";
import { resizeCanvas, startCanvasLoop, type PaintFn } from "./canvas-runtime.js";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion.js";
import { readAmbientMotionPreference } from "../../lib/ambient-motion.js";

/**
 * Paint intensity (globalAlpha applied on top of each paint).
 * Idle/ambient must read clearly through the softened readability veil;
 * scan state boosts further.
 */
/** Preference off / static frame — still readable brand atmosphere. */
const IDLE_ALPHA = 0.62;
/** Ambient motion on (default). */
const AMBIENT_ALPHA = 0.88;
/** Active scan — elevated energy (auto-boost). */
const SCAN_ALPHA = 1;
const SCAN_TIME_SCALE = 1.85;
/** Slightly slower idle drift so uniqueness reads without frenzy. */
const AMBIENT_TIME_SCALE = 1;

function paintScaled(paint: PaintFn, alpha: number): PaintFn {
  return (ctx, t, w, h) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    paint(ctx, t, w, h);
    ctx.restore();
  };
}

function readScanActive(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.dataset.scanActive === "on";
}

/**
 * Full-bleed decorative canvas.
 * Animates when ambient preference is on **or** a scan is running (auto-boost),
 * unless `prefers-reduced-motion: reduce`.
 */
export function AnimatedCanvas({
  paint,
  className = "bg-canvas",
  maxDpr = 1.35,
}: {
  paint: PaintFn;
  className?: string;
  maxDpr?: number;
}) {
  const reduced = usePrefersReducedMotion();
  const ref = useRef<HTMLCanvasElement>(null);
  const [epoch, setEpoch] = useState(0);

  useEffect(() => {
    const bump = () => setEpoch((n) => n + 1);
    window.addEventListener("opena11y:ambient-motion", bump);
    window.addEventListener("opena11y:scan-active", bump);
    return () => {
      window.removeEventListener("opena11y:ambient-motion", bump);
      window.removeEventListener("opena11y:scan-active", bump);
    };
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;

    const scanActive = !reduced && readScanActive();
    const ambientWanted = !reduced && readAmbientMotionPreference();
    const animate = scanActive || ambientWanted;
    const alpha = scanActive ? SCAN_ALPHA : ambientWanted ? AMBIENT_ALPHA : IDLE_ALPHA;
    const timeScale = scanActive ? SCAN_TIME_SCALE : AMBIENT_TIME_SCALE;
    const scaledPaint = paintScaled(paint, alpha);

    if (!animate) {
      const ctx = canvas.getContext("2d", { alpha: true });
      if (!ctx) return;
      const drawStatic = () => {
        const { w, h } = resizeCanvas(canvas, ctx, maxDpr);
        ctx.clearRect(0, 0, w, h);
        scaledPaint(ctx, 0, w, h);
      };
      drawStatic();
      window.addEventListener("resize", drawStatic);
      return () => window.removeEventListener("resize", drawStatic);
    }

    const handle = startCanvasLoop(canvas, scaledPaint, { maxDpr, timeScale });
    return () => handle.stop();
  }, [paint, reduced, maxDpr, epoch]);

  return <canvas ref={ref} className={className} aria-hidden />;
}
