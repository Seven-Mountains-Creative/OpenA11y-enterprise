import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintMeshGlow } from "./paints.js";

/** Mesh glow nodes + filaments — sample site. */
export function MeshGlowBg() {
  return (
    <BgFrame variant="mesh-glow">
      <AnimatedCanvas paint={paintMeshGlow} />
    </BgFrame>
  );
}
