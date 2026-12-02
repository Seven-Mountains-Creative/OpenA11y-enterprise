import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintThreads } from "./paints.js";

/** Flowing interlaced threads — monitoring. */
export function ThreadsBg() {
  return (
    <BgFrame variant="threads">
      <AnimatedCanvas paint={paintThreads} />
    </BgFrame>
  );
}
