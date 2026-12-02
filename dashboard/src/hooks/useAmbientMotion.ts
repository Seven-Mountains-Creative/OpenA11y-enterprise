import { useCallback, useEffect, useState } from "react";
import {
  readAmbientMotionPreference,
  syncAmbientMotionDom,
  writeAmbientMotionPreference,
} from "../lib/ambient-motion.js";
import { usePrefersReducedMotion } from "../components/backgrounds/usePrefersReducedMotion.js";

/**
 * Ambient canvas preference (sidebar toggle).
 * Scan auto-boost is driven separately via `dataset.scanActive` + AnimatedCanvas —
 * reduced-motion always forces static/subtle.
 */
export function useAmbientMotion() {
  const reduced = usePrefersReducedMotion();
  const [prefOn, setPrefOn] = useState(() => readAmbientMotionPreference());

  useEffect(() => {
    const stored = readAmbientMotionPreference();
    setPrefOn(stored);
    syncAmbientMotionDom(stored && !reduced);
  }, [reduced]);

  const setAmbientMotion = useCallback(
    (on: boolean) => {
      writeAmbientMotionPreference(on);
      setPrefOn(on);
      syncAmbientMotionDom(on && !reduced);
    },
    [reduced]
  );

  return {
    preferenceOn: prefOn,
    animate: prefOn && !reduced,
    reducedMotion: reduced,
    setAmbientMotion,
  };
}
