/**
 * First-party atmospheric paints (React Bits / Magic UI–style inspiration).
 * Colors from 7MM green/purple (`BG` in canvas-runtime).
 * AnimatedCanvas applies globalAlpha + optional scan timeScale.
 * Continuous motion when ambient is on **or** a scan is running; t=0 for static frames.
 */
import { BG, rgba, type PaintFn } from "./canvas-runtime.js";

/** Lighter base wash so brand orbs/ribbons stay visible at idle. */
function fillDeep(ctx: CanvasRenderingContext2D, w: number, h: number, a = 0.18) {
  ctx.fillStyle = rgba(BG.deep, a);
  ctx.fillRect(0, 0, w, h);
}

function softOrb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: readonly [number, number, number],
  a: number
) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, a));
  g.addColorStop(0.45, rgba(color, a * 0.35));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** Soft drifting aurora — fallback / generic */
export const paintAurora: PaintFn = (ctx, t, w, h) => {
  fillDeep(ctx, w, h, 0.2);
  softOrb(ctx, w * (0.25 + Math.sin(t * 0.22) * 0.08), h * 0.2, w * 0.55, BG.ice, 0.42);
  softOrb(ctx, w * (0.75 + Math.cos(t * 0.18) * 0.1), h * 0.45, w * 0.48, BG.sky, 0.32);
  softOrb(ctx, w * 0.45, h * (0.75 + Math.sin(t * 0.15) * 0.06), w * 0.4, BG.gold, 0.18);
  // ribbon streaks
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 5; i++) {
    const y0 = h * (0.15 + i * 0.12);
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const y =
        y0 +
        Math.sin(x * 0.008 + t * 0.7 + i) * (28 + i * 6) +
        Math.sin(x * 0.003 - t * 0.4 + i * 2) * 18;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = rgba(i % 2 ? BG.sky : BG.ice, 0.14 + i * 0.02);
    ctx.lineWidth = 18 - i * 2;
    ctx.lineCap = "round";
    ctx.stroke();
  }
  ctx.restore();
};

/** Heavier blurred aurora bands — overview (orb-forward, distinct from silk ribbons) */
export const paintAuroraBlur: PaintFn = (ctx, t, w, h) => {
  fillDeep(ctx, w, h, 0.06);
  softOrb(ctx, w * (0.18 + Math.sin(t * 0.22) * 0.07), h * (0.08 + Math.cos(t * 0.15) * 0.04), w * 0.72, BG.ice, 0.72);
  softOrb(ctx, w * (0.82 + Math.cos(t * 0.19) * 0.07), h * (0.32 + Math.sin(t * 0.17) * 0.05), w * 0.62, BG.sky, 0.58);
  softOrb(ctx, w * (0.42 + Math.sin(t * 0.14) * 0.05), h * (0.82 + Math.cos(t * 0.12) * 0.04), w * 0.58, BG.gold, 0.38);
  softOrb(ctx, w * (0.55 + Math.sin(t * 0.28) * 0.1), h * (0.48 + Math.cos(t * 0.2) * 0.06), w * 0.4, BG.ice, 0.4);
  softOrb(ctx, w * (0.12 + Math.cos(t * 0.16) * 0.05), h * 0.55, w * 0.32, BG.sky, 0.3);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 3; i++) {
    const y0 = h * (0.25 + i * 0.18);
    ctx.beginPath();
    for (let x = -40; x <= w + 40; x += 12) {
      const y = y0 + Math.sin(x * 0.0045 + t * 0.45 + i * 1.4) * (55 + i * 12);
      if (x === -40) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = rgba(i === 1 ? BG.gold : BG.ice, 0.1);
    ctx.lineWidth = 64 - i * 12;
    ctx.stroke();
  }
  ctx.restore();
};

/** Deep vignette + sweeping mist — login */
export const paintDarkVeil: PaintFn = (ctx, t, w, h) => {
  const base = ctx.createRadialGradient(w * 0.5, h * -0.08, 0, w * 0.5, h * 0.45, h * 1.05);
  base.addColorStop(0, rgba(BG.ice, 0.38));
  base.addColorStop(0.35, rgba(BG.sky, 0.14));
  base.addColorStop(1, rgba(BG.deep, 0.55));
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  softOrb(ctx, w * (0.28 + Math.sin(t * 0.18) * 0.12), h * 0.22, w * 0.58, BG.ice, 0.42);
  softOrb(ctx, w * (0.78 + Math.cos(t * 0.14) * 0.1), h * 0.62, w * 0.5, BG.sky, 0.32);
  softOrb(ctx, w * (0.48 + Math.sin(t * 0.11) * 0.06), h * 0.78, w * 0.4, BG.gold, 0.16);

  // sweeping diagonal veils — must read as motion, not a flat wash
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 5; i++) {
    const offset = ((t * 70 + i * 160) % (w + 320)) - 160;
    const g = ctx.createLinearGradient(offset, 0, offset + w * 0.42, h);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.45, rgba(i % 2 ? BG.sky : BG.ice, 0.2));
    g.addColorStop(0.55, rgba(i % 2 ? BG.ice : BG.sky, 0.14));
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  // soft horizon ribbons
  for (let i = 0; i < 3; i++) {
    const y0 = h * (0.28 + i * 0.18);
    ctx.beginPath();
    for (let x = -40; x <= w + 40; x += 10) {
      const y = y0 + Math.sin(x * 0.005 + t * 0.55 + i) * (36 + i * 10);
      if (x === -40) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = rgba(i === 1 ? BG.gold : BG.ice, 0.16);
    ctx.lineWidth = 28 - i * 6;
    ctx.stroke();
  }
  ctx.restore();

  const vig = ctx.createRadialGradient(w / 2, h / 2, h * 0.22, w / 2, h / 2, h * 0.92);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.48)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
};

/** Flowing silk ribbons — sales (idle must read clearly through soft veil) */
export const paintSilk: PaintFn = (ctx, t, w, h) => {
  fillDeep(ctx, w, h, 0.08);
  softOrb(ctx, w * 0.18, h * 0.22, w * 0.58, BG.ice, 0.48);
  softOrb(ctx, w * 0.78, h * 0.48, w * 0.55, BG.sky, 0.42);
  softOrb(ctx, w * 0.48, h * 0.78, w * 0.5, BG.gold, 0.28);

  const bands: { color: readonly [number, number, number]; y: number; amp: number; speed: number; a: number }[] = [
    { color: BG.ice, y: 0.22, amp: 58, speed: 0.55, a: 0.42 },
    { color: BG.sky, y: 0.38, amp: 52, speed: 0.42, a: 0.36 },
    { color: BG.gold, y: 0.52, amp: 48, speed: 0.4, a: 0.3 },
    { color: BG.ice, y: 0.66, amp: 62, speed: 0.65, a: 0.28 },
    { color: BG.sky, y: 0.8, amp: 40, speed: 0.35, a: 0.24 },
  ];

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const b of bands) {
    ctx.beginPath();
    const yBase = h * b.y;
    for (let x = -20; x <= w + 20; x += 6) {
      const y =
        yBase +
        Math.sin(x * 0.0045 + t * b.speed) * b.amp +
        Math.sin(x * 0.0018 - t * b.speed * 0.7) * (b.amp * 0.45);
      if (x === -20) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    // close ribbon underside
    for (let x = w + 20; x >= -20; x -= 6) {
      const y =
        yBase +
        36 +
        Math.sin(x * 0.0045 + t * b.speed + 0.8) * (b.amp * 0.7) +
        Math.sin(x * 0.0018 - t * b.speed * 0.7) * (b.amp * 0.3);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(0, yBase - 80, 0, yBase + 100);
    g.addColorStop(0, rgba(b.color, b.a));
    g.addColorStop(1, rgba(b.color, 0.04));
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.restore();

  // ridge line
  ctx.beginPath();
  for (let x = 0; x <= w; x += 8) {
    const y = h * 0.78 + Math.sin(x * 0.01 + t * 0.3) * 12 + Math.sin(x * 0.004) * 22;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = rgba(BG.ice, 0.45);
  ctx.lineWidth = 1.5;
  ctx.stroke();
};

/** Silk + wave crests — accept invite */
export const paintSilkWaves: PaintFn = (ctx, t, w, h) => {
  paintSilk(ctx, t * 0.9, w, h);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 3; i++) {
    const y0 = h * (0.62 + i * 0.08);
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const y = y0 + Math.sin(x * 0.012 + t * 0.9 + i) * (16 + i * 5);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = rgba(BG.sky, 0.2);
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
};

/** Dot grid with drift — compare */
export const paintDotField: PaintFn = (ctx, t, w, h) => {
  fillDeep(ctx, w, h, 0.1);
  softOrb(ctx, w * 0.75, h * 0.2, w * 0.5, BG.sky, 0.45);
  softOrb(ctx, w * 0.2, h * 0.7, w * 0.42, BG.ice, 0.36);
  const gap = 20;
  const ox = (t * 14) % gap;
  const oy = (t * 10) % gap;
  for (let y = -gap; y < h + gap; y += gap) {
    for (let x = -gap; x < w + gap; x += gap) {
      const px = x + ox;
      const py = y + oy;
      const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.2 + px * 0.02 + py * 0.02));
      ctx.beginPath();
      ctx.arc(px, py, 1.4 * pulse, 0, Math.PI * 2);
      ctx.fillStyle = rgba(BG.ice, 0.18 + pulse * 0.35);
      ctx.fill();
    }
  }
};

/** Dotted field + wave crests — inventory */
export const paintDottedWaves: PaintFn = (ctx, t, w, h) => {
  paintDotField(ctx, t, w, h);
  softOrb(ctx, w * 0.3, h * 0.35, w * 0.5, BG.sky, 0.32);
  softOrb(ctx, w * 0.75, h * 0.7, w * 0.45, BG.ice, 0.36);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    const y0 = h * (0.48 + i * 0.1);
    for (let x = 0; x <= w; x += 6) {
      const y = y0 + Math.sin(x * 0.008 + t * 0.7 + i * 1.5) * (26 + i * 8);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = rgba(i % 2 ? BG.sky : BG.ice, 0.18 + i * 0.04);
    ctx.fill();
  }
  ctx.restore();
};

/** Interlaced flowing threads — monitoring */
export const paintThreads: PaintFn = (ctx, t, w, h) => {
  fillDeep(ctx, w, h, 0.14);
  softOrb(ctx, w * 0.6, h * 0.3, w * 0.45, BG.ice, 0.22);
  softOrb(ctx, w * 0.25, h * 0.7, w * 0.35, BG.sky, 0.14);
  ctx.lineCap = "round";
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 20; i++) {
    const phase = i * 0.45;
    ctx.beginPath();
    for (let x = -20; x <= w + 20; x += 8) {
      const y =
        h * (0.08 + (i / 20) * 0.88) +
        Math.sin(x * 0.005 + t * 0.7 + phase) * 48 +
        Math.sin(x * 0.012 - t * 0.4 + phase) * 22;
      if (x === -20) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const a = 0.18 + 0.28 * (0.5 + 0.5 * Math.sin(t * 1.5 + phase));
    ctx.strokeStyle = rgba(i % 3 === 0 ? BG.sky : BG.ice, a);
    ctx.lineWidth = 1.2 + (i % 4 === 0 ? 1.6 : 0);
    ctx.stroke();
  }
  ctx.restore();
};

/** Layered ocean waves — remediation */
export const paintWaves: PaintFn = (ctx, t, w, h) => {
  fillDeep(ctx, w, h, 0.14);
  softOrb(ctx, w * 0.3, h * 0.2, w * 0.5, BG.sky, 0.15);
  const layers = [
    { y: 0.48, amp: 28, speed: 0.7, color: BG.sky, a: 0.16 },
    { y: 0.58, amp: 34, speed: 0.55, color: BG.ice, a: 0.2 },
    { y: 0.7, amp: 26, speed: 0.4, color: BG.ice, a: 0.28 },
    { y: 0.82, amp: 18, speed: 0.3, color: BG.deep, a: 0.55 },
  ];
  for (const L of layers) {
    ctx.beginPath();
    const yBase = h * L.y;
    ctx.moveTo(0, h);
    ctx.lineTo(0, yBase);
    for (let x = 0; x <= w; x += 8) {
      const y =
        yBase +
        Math.sin(x * 0.006 + t * L.speed) * L.amp +
        Math.sin(x * 0.015 - t * L.speed * 1.2) * (L.amp * 0.4);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = rgba(L.color, L.a);
    ctx.fill();
  }
};

/** Rotating light rays — unused route spare / plesk-adjacent feel */
export const paintLightRays: PaintFn = (ctx, t, w, h) => {
  fillDeep(ctx, w, h, 0.22);
  const cx = w * 0.08;
  const cy = h * 0.08;
  softOrb(ctx, cx, cy, w * 0.35, BG.ice, 0.35);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(t * 0.12);
  const rays = 14;
  for (let i = 0; i < rays; i++) {
    const a0 = (i / rays) * Math.PI * 2;
    const a1 = a0 + 0.12;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, Math.max(w, h) * 1.2, a0, a1);
    ctx.closePath();
    ctx.fillStyle = rgba(i % 2 ? BG.sky : BG.ice, 0.06 + (i % 3) * 0.02);
    ctx.fill();
  }
  ctx.restore();
};

/** Cached lo-res noise tile for grain variants (cheap to blit each frame). */
let noiseTile: HTMLCanvasElement | null = null;
function getNoiseTile(): HTMLCanvasElement {
  if (noiseTile) return noiseTile;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const nctx = c.getContext("2d");
  if (nctx) {
    const img = nctx.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = (Math.random() * 255) | 0;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = (Math.random() * 90) | 0;
    }
    nctx.putImageData(img, 0, 0);
  }
  noiseTile = c;
  return c;
}

function blitGrain(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, alpha: number) {
  const tile = getNoiseTile();
  ctx.save();
  ctx.globalAlpha = alpha;
  const ox = (t * 18) % 128;
  const oy = (t * 12) % 128;
  for (let y = -128; y < h + 128; y += 128) {
    for (let x = -128; x < w + 128; x += 128) {
      ctx.drawImage(tile, x + ox, y + oy);
    }
  }
  ctx.restore();
}

/** Grainy gradient wash — manual AA */
export const paintGrainient: PaintFn = (ctx, t, w, h) => {
  fillDeep(ctx, w, h, 0.2);
  softOrb(ctx, w * (0.22 + Math.sin(t * 0.2) * 0.05), h * 0.3, w * 0.55, BG.gold, 0.28);
  softOrb(ctx, w * (0.78 + Math.cos(t * 0.18) * 0.05), h * 0.65, w * 0.5, BG.ice, 0.26);
  softOrb(ctx, w * 0.5, h * (0.15 + Math.sin(t * 0.15) * 0.04), w * 0.35, BG.sky, 0.12);
  blitGrain(ctx, w, h, t, 0.22);
};

/** Heavy grain + mass orbs — markets */
export const paintGrainMass: PaintFn = (ctx, t, w, h) => {
  fillDeep(ctx, w, h, 0.14);
  softOrb(ctx, w * (0.2 + Math.sin(t * 0.18) * 0.06), h * 0.25, w * 0.6, BG.gold, 0.32);
  softOrb(ctx, w * (0.75 + Math.cos(t * 0.14) * 0.05), h * 0.7, w * 0.55, BG.ice, 0.28);
  softOrb(ctx, w * 0.5, h * 0.5, w * 0.3, BG.sky, 0.1);
  blitGrain(ctx, w, h, t * 1.15, 0.28);
};

/** Soft particle field — opportunity detail */
export const paintParticles: PaintFn = (ctx, t, w, h) => {
  fillDeep(ctx, w, h, 0.18);
  softOrb(ctx, w * 0.5, h * 0.4, w * 0.4, BG.ice, 0.12);
  const count = 48;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const seed = i * 97.13;
    const x = ((Math.sin(seed) * 0.5 + 0.5) * w + Math.sin(t * 0.35 + seed) * 40 + w) % w;
    const y = ((Math.cos(seed * 1.3) * 0.5 + 0.5) * h + Math.cos(t * 0.28 + seed) * 30 + h) % h;
    pts.push({ x, y });
    ctx.beginPath();
    ctx.arc(x, y, 1.4 + (i % 3) * 0.6, 0, Math.PI * 2);
    ctx.fillStyle = rgba(BG.ice, 0.35 + (i % 5) * 0.06);
    ctx.fill();
  }
  ctx.lineWidth = 0.8;
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      const dx = pts[i].x - pts[j].x;
      const dy = pts[i].y - pts[j].y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 140 * 140) {
        const a = 0.12 * (1 - Math.sqrt(d2) / 140);
        ctx.strokeStyle = rgba(BG.ice, a);
        ctx.beginPath();
        ctx.moveTo(pts[i].x, pts[i].y);
        ctx.lineTo(pts[j].x, pts[j].y);
        ctx.stroke();
      }
    }
  }
};

/** Terminal grid + scan — admin health */
export const paintTerminalGrid: PaintFn = (ctx, t, w, h) => {
  fillDeep(ctx, w, h, 0.18);
  softOrb(ctx, w * 0.8, h * 0.2, w * 0.4, BG.ice, 0.22);
  softOrb(ctx, w * 0.2, h * 0.75, w * 0.3, BG.sky, 0.12);
  const gap = 32;
  ctx.strokeStyle = rgba(BG.ice, 0.16);
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += gap) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += gap) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  // scan bar
  const sy = ((t * 80) % (h + 120)) - 60;
  const g = ctx.createLinearGradient(0, sy - 40, 0, sy + 40);
  g.addColorStop(0, "rgba(126,200,184,0)");
  g.addColorStop(0.5, rgba(BG.ice, 0.18));
  g.addColorStop(1, "rgba(126,200,184,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, sy - 40, w, 80);

  // blink nodes
  for (let i = 0; i < 12; i++) {
    const x = ((i * 97) % Math.floor(w / gap)) * gap + gap / 2;
    const y = ((i * 53) % Math.floor(h / gap)) * gap + gap / 2;
    const on = 0.5 + 0.5 * Math.sin(t * 3 + i);
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = rgba(BG.ice, 0.15 + on * 0.45);
    ctx.fill();
  }
};

/** Orbiting rings — Plesk */
export const paintOrbitRings: PaintFn = (ctx, t, w, h) => {
  fillDeep(ctx, w, h, 0.2);
  const cx = w * 0.5;
  const cy = h * 0.48;
  softOrb(ctx, cx, cy, w * 0.25, BG.ice, 0.15);
  const rings = [
    { r: Math.min(w, h) * 0.38, speed: 0.25, color: BG.ice, w: 1.5 },
    { r: Math.min(w, h) * 0.28, speed: -0.35, color: BG.sky, w: 1.2 },
    { r: Math.min(w, h) * 0.18, speed: 0.55, color: BG.gold, w: 1.4 },
  ];
  for (const R of rings) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * R.speed);
    ctx.beginPath();
    ctx.ellipse(0, 0, R.r, R.r * 0.62, 0.4, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(R.color, 0.35);
    ctx.lineWidth = R.w;
    ctx.stroke();
    // satellite dots
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const x = Math.cos(a) * R.r;
      const y = Math.sin(a) * R.r * 0.62;
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fillStyle = rgba(R.color, 0.7);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fillStyle = rgba(BG.ice, 0.9);
  ctx.shadowColor = rgba(BG.ice, 0.6);
  ctx.shadowBlur = 16;
  ctx.fill();
  ctx.shadowBlur = 0;
};

/** Mesh glow nodes — sample site */
export const paintMeshGlow: PaintFn = (ctx, t, w, h) => {
  fillDeep(ctx, w, h, 0.2);
  const nodes = [
    { x: 0.2, y: 0.25, r: 0.28, c: BG.sky, s: 0.2 },
    { x: 0.7, y: 0.35, r: 0.24, c: BG.ice, s: 0.25 },
    { x: 0.4, y: 0.7, r: 0.3, c: BG.gold, s: 0.18 },
    { x: 0.8, y: 0.75, r: 0.22, c: BG.ice, s: 0.22 },
    { x: 0.55, y: 0.2, r: 0.2, c: BG.sky, s: 0.3 },
  ];
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const n of nodes) {
    const x = w * (n.x + Math.sin(t * n.s) * 0.04);
    const y = h * (n.y + Math.cos(t * n.s * 0.9) * 0.04);
    softOrb(ctx, x, y, w * n.r, n.c, 0.28);
  }
  ctx.restore();
  // connecting filaments
  ctx.lineWidth = 1;
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      const ax = w * (a.x + Math.sin(t * a.s) * 0.04);
      const ay = h * (a.y + Math.cos(t * a.s * 0.9) * 0.04);
      const bx = w * (b.x + Math.sin(t * b.s) * 0.04);
      const by = h * (b.y + Math.cos(t * b.s * 0.9) * 0.04);
      ctx.strokeStyle = rgba(BG.ice, 0.08);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
  }
};
