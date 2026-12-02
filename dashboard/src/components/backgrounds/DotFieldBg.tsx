import { AnimatedCanvas } from "./AnimatedCanvas.js";
import { BgFrame } from "./BgFrame.js";
import { paintDotField } from "./paints.js";

/** Drifting pulse-dot field — compare scans. */
export function DotFieldBg() {
  return (
    <BgFrame variant="dot-field">
      <AnimatedCanvas paint={paintDotField} />
    </BgFrame>
  );
}
