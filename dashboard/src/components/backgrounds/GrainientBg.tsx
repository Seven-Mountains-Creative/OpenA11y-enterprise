import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintGrainient } from "./paints.js";

/** Grainy gradient wash — manual AA guide. */
export function GrainientBg() {
  return (
    <BgFrame variant="grainient">
      <AnimatedCanvas paint={paintGrainient} />
    </BgFrame>
  );
}
