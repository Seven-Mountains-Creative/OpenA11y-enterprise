import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintParticles } from "./paints.js";

/** Linked particle field — sales opportunity. */
export function ParticlesBg() {
  return (
    <BgFrame variant="particles">
      <AnimatedCanvas paint={paintParticles} />
    </BgFrame>
  );
}
