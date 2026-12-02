import type { ComponentType } from "react";
import type { BackgroundId } from "./types.js";
import { AuroraBg } from "./AuroraBg.js";
import { AuroraBlurBg } from "./AuroraBlurBg.js";
import { DarkVeilBg } from "./DarkVeilBg.js";
import { SilkBg } from "./SilkBg.js";
import { SilkWavesBg } from "./SilkWavesBg.js";
import { DotFieldBg } from "./DotFieldBg.js";
import { DottedWavesBg } from "./DottedWavesBg.js";
import { ThreadsBg } from "./ThreadsBg.js";
import { WavesBg } from "./WavesBg.js";
import { LightRaysBg } from "./LightRaysBg.js";
import { GrainientBg } from "./GrainientBg.js";
import { GrainMassBg } from "./GrainMassBg.js";
import { ParticlesBg } from "./ParticlesBg.js";
import { TerminalGridBg } from "./TerminalGridBg.js";
import { OrbitRingsBg } from "./OrbitRingsBg.js";
import { MeshGlowBg } from "./MeshGlowBg.js";

export type { BackgroundId } from "./types.js";
export { BACKGROUND_LABELS } from "./types.js";

const MAP: Record<BackgroundId, ComponentType> = {
  aurora: AuroraBg,
  "aurora-blur": AuroraBlurBg,
  "dark-veil": DarkVeilBg,
  silk: SilkBg,
  "silk-waves": SilkWavesBg,
  "dot-field": DotFieldBg,
  "dotted-waves": DottedWavesBg,
  threads: ThreadsBg,
  waves: WavesBg,
  "light-rays": LightRaysBg,
  grainient: GrainientBg,
  "grain-mass": GrainMassBg,
  particles: ParticlesBg,
  "terminal-grid": TerminalGridBg,
  "orbit-rings": OrbitRingsBg,
  "mesh-glow": MeshGlowBg,
};

/**
 * Route → unique background.
 * Catalog inspiration: user-supplied 7M designer library (React Bits Bg + Magic UI–style Backgrounds listing).
 * Implementations are first-party CSS/SVG/canvas adaptations — not installed catalog packages.
 */
export const ROUTE_BACKGROUNDS: Record<string, BackgroundId> = {
  "/login": "dark-veil",
  "/accept-invite": "silk-waves",
  "/": "aurora-blur",
  "/sales": "silk",
  "/inventory": "dotted-waves",
  "/monitoring": "threads",
  "/remediation": "waves",
  "/admin/plesk": "orbit-rings",
  "/admin/markets": "grain-mass",
  "/admin/health": "terminal-grid",
  "/compare": "dot-field",
  "/manual-aa": "grainient",
  "/sr-preview": "terminal-grid",
};
export function backgroundForPath(pathname: string): BackgroundId {
  if (pathname.startsWith("/sales/opportunities/")) return "silk";
  if (pathname.startsWith("/sites/")) return "mesh-glow";
  return ROUTE_BACKGROUNDS[pathname] ?? "aurora";
}

export function PageBackground({ id }: { id: BackgroundId }) {
  const Comp = MAP[id] ?? AuroraBg;
  return <Comp />;
}
