import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintAurora } from "./paints.js";

/** Soft drifting aurora ribbons — generic fallback. */
export function AuroraBg() {
  return (
    <BgFrame variant="aurora">
      <AnimatedCanvas paint={paintAurora} />
    </BgFrame>
  );
}
