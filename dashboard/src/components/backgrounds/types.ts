/** First-party background variants inspired by 7M / React Bits / Magic UI–style listings (user-supplied). */
export type BackgroundId =
  | "aurora"
  | "aurora-blur"
  | "dark-veil"
  | "silk"
  | "silk-waves"
  | "dot-field"
  | "dotted-waves"
  | "threads"
  | "waves"
  | "light-rays"
  | "grainient"
  | "grain-mass"
  | "particles"
  | "terminal-grid"
  | "orbit-rings"
  | "mesh-glow";

export const BACKGROUND_LABELS: Record<BackgroundId, string> = {
  aurora: "Aurora",
  "aurora-blur": "Aurora Blur",
  "dark-veil": "Dark Veil",
  silk: "Silk",
  "silk-waves": "Silk Waves",
  "dot-field": "Dot Field",
  "dotted-waves": "Dotted Waves",
  threads: "Threads",
  waves: "Waves",
  "light-rays": "Light Rays",
  grainient: "Grainient",
  "grain-mass": "Grain Mass",
  particles: "Particles",
  "terminal-grid": "Terminal Grid",
  "orbit-rings": "Orbit Rings",
  "mesh-glow": "Mesh Glow",
};
