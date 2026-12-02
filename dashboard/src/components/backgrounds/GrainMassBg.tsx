import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintGrainMass } from "./paints.js";

/** Heavy grain + mass orbs — markets. */
export function GrainMassBg() {
  return (
    <BgFrame variant="grain-mass">
      <AnimatedCanvas paint={paintGrainMass} />
    </BgFrame>
  );
}
