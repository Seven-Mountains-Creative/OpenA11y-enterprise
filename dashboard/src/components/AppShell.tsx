import { useLayoutEffect, useRef } from "react";
import { NavLink, Route, Routes } from "react-router-dom";
import gsap from "gsap";
import { MOTION, motionEnabled } from "../motion/theme.js";
import { BrandLogo } from "./BrandLogo.js";
import { ShellBackground } from "./ShellBackground.js";
import { ScanStatusProvider } from "../context/ScanStatusContext.js";
import { MotionPage } from "./MotionPage.js";
import { BRAND } from "../brand.js";
import { ComparePage } from "../pages/ComparePage.js";
import { HomePage } from "../pages/HomePage.js";
import { ManualCoveragePage } from "../pages/ManualCoveragePage.js";
import { SitePage } from "../pages/SitePage.js";

function navClass({ isActive }: { isActive: boolean }): string {
  return isActive ? "nav-link nav-link--active" : "nav-link";
}

export function AppShell() {
  const navRef = useRef<HTMLElement>(null);
  const brandRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!motionEnabled()) return;
    const nav = navRef.current;
    const brand = brandRef.current;
    const targets = [
      ...(brand ? [brand] : []),
      ...(nav ? Array.from(nav.querySelectorAll(".nav-link")) : []),
      ...(nav?.closest(".sidebar")?.querySelectorAll(".oss-badge, .sidebar-foot") ?? []),
    ];
    if (!targets.length) return;
    gsap.fromTo(
      targets,
      { opacity: 0, x: -8, filter: `blur(${MOTION.blurPx}px)` },
      {
        opacity: 1,
        x: 0,
        filter: "blur(0px)",
        duration: MOTION.duration,
        stagger: MOTION.stagger,
        ease: MOTION.ease,
        clearProps: "filter",
      }
    );
  }, []);

  return (
    <ScanStatusProvider>
    <div className="shell">
      <ShellBackground />
      <aside className="sidebar">
        <div ref={brandRef}>
          <BrandLogo />
        </div>
        <nav ref={navRef} className="nav" aria-label="Primary">
          <NavLink to="/" className={navClass} end>
            Overview
          </NavLink>
          <NavLink to="/sites/demo" className={navClass}>
            Sample site
          </NavLink>
          <NavLink to="/compare" className={navClass}>
            Compare scans
          </NavLink>
          <NavLink to="/manual-aa" className={navClass}>
            Manual AA guide
          </NavLink>
        </nav>
        <div className="sidebar-oss">
          <a
            className="oss-badge"
            href={BRAND.github}
            target="_blank"
            rel="noreferrer"
            title="View source on GitHub"
          >
            <span className="oss-badge__dot" aria-hidden />
            Open source · {BRAND.license}
          </a>
        </div>
        <p className="sidebar-foot">
          Tester UI (Vite). Scanner API defaults to <code>http://localhost:8787</code> — set{" "}
          <code>VITE_SCANNER_URL</code> when deploying.
        </p>
      </aside>
      <main className="main">
        <Routes>
          <Route
            path="/"
            element={
              <MotionPage>
                <HomePage />
              </MotionPage>
            }
          />
          <Route
            path="/sites/:siteId"
            element={
              <MotionPage>
                <SitePage />
              </MotionPage>
            }
          />
          <Route
            path="/compare"
            element={
              <MotionPage>
                <ComparePage />
              </MotionPage>
            }
          />
          <Route
            path="/manual-aa"
            element={
              <MotionPage>
                <ManualCoveragePage />
              </MotionPage>
            }
          />
        </Routes>
      </main>
    </div>
    </ScanStatusProvider>
  );
}
