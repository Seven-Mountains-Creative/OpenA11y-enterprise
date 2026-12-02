import { useLocation } from "react-router-dom";
import { ScanPhaseHud } from "./effects/ScanPhaseHud.js";
import { PageBackground, backgroundForPath } from "./backgrounds/index.js";
import { usePageBackground } from "../context/PageBackgroundContext.js";
import { useEffect } from "react";

/**
 * Hosts the active page background (one decorative layer) + scan HUD.
 * Background motion owner: CSS / canvas per variant — not GSAP on the same nodes.
 */
export function ShellBackground() {
  const { background, setBackground } = usePageBackground();
  const location = useLocation();

  useEffect(() => {
    setBackground(backgroundForPath(location.pathname));
  }, [location.pathname, setBackground]);

  return (
    <>
      <div className="shell-fx shell-fx--page-bg" aria-hidden>
        <PageBackground id={background} />
      </div>
      <ScanPhaseHud />
    </>
  );
}
