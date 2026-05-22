import { useEffect, useRef, type CSSProperties } from "react";
import gsap from "gsap";
import { useScanStatus } from "../context/ScanStatusContext.js";
import { motionEnabled } from "../motion/theme.js";
import { AuroraBackground } from "./effects/AuroraBackground.js";
import { BackgroundBeams } from "./effects/BackgroundBeams.js";
import { BackgroundGlow } from "./effects/BackgroundGlow.js";
import { DotBackground } from "./effects/DotBackground.js";
import { ScanMeteors } from "./effects/ScanMeteors.js";
import { ScanPhaseHud } from "./effects/ScanPhaseHud.js";
import { Sparkles } from "./effects/Sparkles.js";

export function ShellBackground() {
  const { active } = useScanStatus();
  const fxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = fxRef.current;
    if (!root || !motionEnabled()) return;
    gsap.to(root, {
      "--fx-scan": active ? 1 : 0,
      duration: 1.1,
      ease: "power2.inOut",
    });
  }, [active]);

  return (
    <>
      <div
        ref={fxRef}
        className={`shell-fx ${active ? "shell-fx--scanning" : ""}`}
        style={{ "--fx-scan": active ? 1 : 0 } as CSSProperties}
        aria-hidden
      >
        <BackgroundGlow active={active} />
        <AuroraBackground scanning={active} />
        <DotBackground />
        <BackgroundBeams active={active} />
        <ScanMeteors active={active} />
        <Sparkles density={active ? 72 : 40} />
      </div>
      <ScanPhaseHud />
    </>
  );
}
