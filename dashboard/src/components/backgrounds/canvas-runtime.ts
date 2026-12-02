/** Shared canvas helpers for page backgrounds — DPR-capped, pausable, free/first-party. */

/**
 * 7MM brand paints — solid CTAs stay #145629 / #62408e;
 * atmospheric canvas uses lifted greens/purples so motion reads on black.
 */
export const BG = {
  /** Lifted green for idle atmosphere (reads on deep field) */
  ice: [46, 160, 90] as const,
  green: [20, 86, 41] as const,
  /** Lifted purple for idle atmosphere */
  sky: [155, 120, 210] as const,
  purple: [98, 64, 142] as const,
  /** Soft highlight (green ridge lift) */
  gold: [72, 190, 120] as const,
  /** Soft purple wash */
  mist: [196, 168, 232] as const,
  deep: [0, 0, 0] as const,
};

export function rgba(rgb: readonly [number, number, number], a: number): string {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
}

export function resizeCanvas(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  maxDpr = 1.75
): { w: number; h: number; dpr: number } {
  const parent = canvas.parentElement;
  const w = Math.max(1, parent?.clientWidth ?? window.innerWidth);
  const h = Math.max(1, parent?.clientHeight ?? window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const tw = Math.floor(w * dpr);
  const th = Math.floor(h * dpr);
  if (canvas.width !== tw || canvas.height !== th) {
    canvas.width = tw;
    canvas.height = th;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h, dpr };
}

export type PaintFn = (ctx: CanvasRenderingContext2D, t: number, w: number, h: number) => void;

export type CanvasLoopHandle = {
  stop: () => void;
  redrawStatic: () => void;
};

/**
 * RAF loop with IntersectionObserver + Page Visibility pause.
 * `t` is seconds since start (paused time does not advance).
 */
export function startCanvasLoop(
  canvas: HTMLCanvasElement,
  paint: PaintFn,
  opts?: { maxDpr?: number; /** Multiplies elapsed seconds (scan boost). */ timeScale?: number }
): CanvasLoopHandle {
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) {
    return { stop: () => {}, redrawStatic: () => {} };
  }

  const timeScale = opts?.timeScale && opts.timeScale > 0 ? opts.timeScale : 1;
  let raf = 0;
  let running = false;
  let visible = true;
  let pageVisible = typeof document === "undefined" ? true : document.visibilityState !== "hidden";
  let start = performance.now();
  let pausedAt = 0;
  let pauseAccum = 0;

  const draw = (now: number) => {
    if (!running) return;
    const { w, h } = resizeCanvas(canvas, ctx, opts?.maxDpr);
    const t = ((now - start - pauseAccum) / 1000) * timeScale;
    ctx.clearRect(0, 0, w, h);
    paint(ctx, t, w, h);
    raf = requestAnimationFrame(draw);
  };

  const play = () => {
    if (running || !visible || !pageVisible) return;
    if (pausedAt) {
      pauseAccum += performance.now() - pausedAt;
      pausedAt = 0;
    }
    running = true;
    raf = requestAnimationFrame(draw);
  };

  const pause = () => {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    pausedAt = performance.now();
  };

  const sync = () => {
    if (visible && pageVisible) play();
    else pause();
  };

  const io = new IntersectionObserver(
    ([entry]) => {
      visible = entry?.isIntersecting ?? false;
      sync();
    },
    { threshold: 0.01 }
  );
  io.observe(canvas);

  const onVis = () => {
    pageVisible = document.visibilityState !== "hidden";
    sync();
  };
  document.addEventListener("visibilitychange", onVis);

  const onResize = () => {
    const { w, h } = resizeCanvas(canvas, ctx, opts?.maxDpr);
    const t = (performance.now() - start - pauseAccum) / 1000;
    ctx.clearRect(0, 0, w, h);
    paint(ctx, t, w, h);
  };
  window.addEventListener("resize", onResize);

  // Kick first frame + loop
  onResize();
  play();

  return {
    stop: () => {
      pause();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("resize", onResize);
    },
    redrawStatic: () => {
      const { w, h } = resizeCanvas(canvas, ctx, opts?.maxDpr);
      ctx.clearRect(0, 0, w, h);
      paint(ctx, 0, w, h);
    },
  };
}
