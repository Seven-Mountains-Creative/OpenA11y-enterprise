import { useEffect, useLayoutEffect, useId, useRef, useState } from "react";
import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import gsap from "gsap";
import { ROLE_LABELS } from "@global-wcag/shared";
import { MOTION, motionEnabled } from "../motion/theme.js";
import { BrandLogo } from "./BrandLogo.js";
import { ShellBackground } from "./ShellBackground.js";
import { ScanStatusProvider } from "../context/ScanStatusContext.js";
import { PageBackgroundProvider } from "../context/PageBackgroundContext.js";
import { AuthProvider, useAuth } from "../context/AuthContext.js";
import { MotionPage } from "./MotionPage.js";
import { BRAND } from "../brand.js";
import { Button, Checkbox } from "./ui/index.js";
import { useAmbientMotion } from "../hooks/useAmbientMotion.js";
import {
  RequireAdminHealth,
  RequireDevTools,
  RequireInventory,
  RequireMarkets,
  RequireMonitoring,
  RequirePleskAdmin,
  RequireRemediation,
  RequireSales,
  RequireSrPreview,
} from "./RequireAccess.js";
import {
  canAccessAdminHealth,
  canAccessDevTools,
  canAccessInventory,
  canAccessMarkets,
  canAccessMonitoring,
  canAccessPlatformSection,
  canAccessPleskAdmin,
  canAccessSales,
  canAccessSrPreview,
} from "../lib/nav-access.js";
import { ComparePage } from "../pages/ComparePage.js";
import { HomePage } from "../pages/HomePage.js";
import { ManualCoveragePage } from "../pages/ManualCoveragePage.js";
import { SitePage } from "../pages/SitePage.js";
import { LoginPage } from "../pages/LoginPage.js";
import { AcceptInvitePage } from "../pages/AcceptInvitePage.js";
import { SalesPortalPage } from "../pages/SalesPortalPage.js";
import { SalesOpportunityPage } from "../pages/SalesOpportunityPage.js";
import { InventoryPage } from "../pages/InventoryPage.js";
import { PleskServersPage } from "../pages/PleskServersPage.js";
import { MarketsAdminPage } from "../pages/MarketsAdminPage.js";
import { MonitoringPage } from "../pages/MonitoringPage.js";
import { RemediationPage } from "../pages/RemediationPage.js";
import { AdminHealthPage } from "../pages/AdminHealthPage.js";
import { SrPreviewPage } from "../pages/SrPreviewPage.js";

function navClass({ isActive }: { isActive: boolean }): string {
  return isActive ? "nav-link nav-link--active" : "nav-link";
}

function AppShellInner() {
  const navRef = useRef<HTMLElement>(null);
  const brandRef = useRef<HTMLDivElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const { user, logout, can, loading, providers } = useAuth();
  const { preferenceOn, reducedMotion, setAmbientMotion } = useAmbientMotion();
  const [navOpen, setNavOpen] = useState(false);
  const [isNarrow, setIsNarrow] = useState(false);
  const location = useLocation();
  const navId = useId();
  const ambientId = useId();

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    const sync = () => setIsNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const access = {
    can,
    allowDevOpenAuth: providers?.allowDevOpenAuth,
    hasRealUser: Boolean(user) && user?.id !== "dev-open-auth",
  };
  const showSales = canAccessSales(access);
  const showDevTools = canAccessDevTools(access);
  const showSrPreview = canAccessSrPreview(access);
  const showInventory = canAccessInventory(access);
  const showMonitoring = canAccessMonitoring(access);
  const showPlesk = canAccessPleskAdmin(access);
  const showMarkets = canAccessMarkets(access);
  const showHealth = canAccessAdminHealth(access);
  const showWorkspace = showInventory || showMonitoring;
  const showAdmin = showPlesk || showMarkets || showHealth;
  const showPlatform =
    canAccessPlatformSection(access) && (showDevTools || showWorkspace || showAdmin);

  useEffect(() => {
    setNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!navOpen || !isNarrow) return;
    const sidebar = document.getElementById(navId);
    const focusables = () => {
      if (!sidebar) return [] as HTMLElement[];
      return Array.from(
        sidebar.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true");
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setNavOpen(false);
        menuBtnRef.current?.focus();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables();
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    focusables()[0]?.focus();

    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [navOpen, navId, isNarrow]);

  useLayoutEffect(() => {
    if (!motionEnabled()) return;
    const nav = navRef.current;
    const brand = brandRef.current;
    const targets = [
      ...(brand ? [brand] : []),
      ...(nav ? Array.from(nav.querySelectorAll(".nav-link, .nav-section__label")) : []),
      ...(nav?.closest(".sidebar")?.querySelectorAll(".oss-badge, .sidebar-foot, .session-box") ?? []),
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
  }, [user?.id]);

  const salesOnlyNav = showSales && !showPlatform;

  return (
    <PageBackgroundProvider>
      <ScanStatusProvider>
        <div className={`shell${navOpen ? " shell--nav-open" : ""}`}>
          <a className="skip-link" href="#main-content">
            Skip to main content
          </a>
          <ShellBackground />
          <header className="mobile-bar">
            <BrandLogo compact />
            <Button
              ref={menuBtnRef}
              type="button"
              variant="secondary"
              className="mobile-nav-toggle"
              aria-expanded={navOpen}
              aria-controls={navId}
              onClick={() => setNavOpen((o) => !o)}
            >
              {navOpen ? "Close menu" : "Menu"}
            </Button>
          </header>
          {navOpen ? (
            <button
              type="button"
              className="nav-backdrop"
              aria-label="Close navigation"
              onClick={() => {
                setNavOpen(false);
                menuBtnRef.current?.focus();
              }}
            />
          ) : null}
          <aside
            id={navId}
            className="sidebar"
            aria-label="App"
            /* Only hide off-canvas drawer on narrow viewports — never aria-hide desktop nav */
            aria-hidden={isNarrow && !navOpen ? true : undefined}
            {...(isNarrow && navOpen ? { "aria-modal": true as const, role: "dialog" } : {})}
          >
            <div ref={brandRef} className="sidebar-brand-wrap">
              <BrandLogo />
            </div>
            <nav ref={navRef} className="nav" aria-label="Primary">
              {showSales ? (
                <div className="nav-section">
                  <p className="nav-section__label">Sales</p>
                  <NavLink to="/sales" className={navClass} end={false}>
                    Scan a website
                  </NavLink>
                </div>
              ) : null}

              {showPlatform && showWorkspace ? (
                <div className="nav-section">
                  <p className="nav-section__label">Workspace</p>
                  {showInventory ? (
                    <NavLink to="/inventory" className={navClass}>
                      Hosted sites
                    </NavLink>
                  ) : null}
                  {showMonitoring ? (
                    <NavLink to="/monitoring" className={navClass}>
                      Monitoring
                    </NavLink>
                  ) : null}
                </div>
              ) : null}

              {showPlatform && showAdmin ? (
                <div className="nav-section">
                  <p className="nav-section__label">Admin</p>
                  {showPlesk ? (
                    <NavLink to="/admin/plesk" className={navClass}>
                      Servers
                    </NavLink>
                  ) : null}
                  {showMarkets ? (
                    <NavLink to="/admin/markets" className={navClass}>
                      Markets &amp; team
                    </NavLink>
                  ) : null}
                  {showHealth ? (
                    <NavLink to="/admin/health" className={navClass}>
                      System health
                    </NavLink>
                  ) : null}
                </div>
              ) : null}

              {showPlatform && showDevTools ? (
                <div className="nav-section">
                  <p className="nav-section__label">Developer tools</p>
                  <NavLink to="/" className={navClass} end>
                    Run a scan
                  </NavLink>
                  <NavLink to="/sites/demo" className={navClass}>
                    Demo report
                  </NavLink>
                  <NavLink to="/compare" className={navClass}>
                    Compare scans
                  </NavLink>
                  <NavLink to="/manual-aa" className={navClass}>
                    Manual checks
                  </NavLink>
                  {showSrPreview ? (
                    <NavLink to="/sr-preview" className={navClass}>
                      Screen reader preview
                    </NavLink>
                  ) : null}
                </div>
              ) : null}
            </nav>

            <div className="session-box">
              {loading ? (
                <p className="muted-sm">Checking your session…</p>
              ) : user ? (
                <>
                  <p className="session-user">{user.name || user.email}</p>
                  <p className="muted-sm">{ROLE_LABELS[user.role] ?? user.role}</p>
                  <Button type="button" variant="ghost" onClick={() => void logout()}>
                    Sign out
                  </Button>
                </>
              ) : (
                <>
                  <p className="muted-sm">Not signed in</p>
                  <NavLink to="/login" className="nav-link">
                    Sign in
                  </NavLink>
                </>
              )}
              <div className="session-ambient">
                <Checkbox
                  id={ambientId}
                  checked={preferenceOn}
                  disabled={reducedMotion}
                  onChange={(e) => setAmbientMotion(e.target.checked)}
                  label={
                    reducedMotion
                      ? "Motion off (system setting)"
                      : "Animated backgrounds"
                  }
                />
              </div>
            </div>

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
              {salesOnlyNav
                ? "Scan a site, review results, download reports. Automated checks help plan fixes — they do not prove legal conformance."
                : "Accessibility scans assist WCAG evaluation. They do not prove legal conformance."}
            </p>
          </aside>
          <main id="main-content" className="main" tabIndex={-1}>
            <Routes>
              <Route
                path="/login"
                element={
                  <MotionPage>
                    <LoginPage />
                  </MotionPage>
                }
              />
              <Route
                path="/accept-invite"
                element={
                  <MotionPage>
                    <AcceptInvitePage />
                  </MotionPage>
                }
              />
              <Route
                path="/"
                element={
                  <RequireDevTools redirectHome>
                    <MotionPage>
                      <HomePage />
                    </MotionPage>
                  </RequireDevTools>
                }
              />
              <Route
                path="/sales"
                element={
                  <RequireSales>
                    <MotionPage>
                      <SalesPortalPage />
                    </MotionPage>
                  </RequireSales>
                }
              />
              <Route
                path="/sales/opportunities/:opportunityId"
                element={
                  <RequireSales>
                    <MotionPage>
                      <SalesOpportunityPage />
                    </MotionPage>
                  </RequireSales>
                }
              />
              <Route
                path="/inventory"
                element={
                  <RequireInventory>
                    <MotionPage>
                      <InventoryPage />
                    </MotionPage>
                  </RequireInventory>
                }
              />
              <Route
                path="/monitoring"
                element={
                  <RequireMonitoring>
                    <MotionPage>
                      <MonitoringPage />
                    </MotionPage>
                  </RequireMonitoring>
                }
              />
              <Route
                path="/remediation"
                element={
                  <RequireRemediation>
                    <MotionPage>
                      <RemediationPage />
                    </MotionPage>
                  </RequireRemediation>
                }
              />
              <Route
                path="/admin/plesk"
                element={
                  <RequirePleskAdmin>
                    <MotionPage>
                      <PleskServersPage />
                    </MotionPage>
                  </RequirePleskAdmin>
                }
              />
              <Route
                path="/admin/markets"
                element={
                  <RequireMarkets>
                    <MotionPage>
                      <MarketsAdminPage />
                    </MotionPage>
                  </RequireMarkets>
                }
              />
              <Route
                path="/admin/health"
                element={
                  <RequireAdminHealth>
                    <MotionPage>
                      <AdminHealthPage />
                    </MotionPage>
                  </RequireAdminHealth>
                }
              />
              <Route
                path="/sites/:siteId"
                element={
                  <RequireDevTools>
                    <MotionPage>
                      <SitePage />
                    </MotionPage>
                  </RequireDevTools>
                }
              />
              <Route
                path="/compare"
                element={
                  <RequireDevTools>
                    <MotionPage>
                      <ComparePage />
                    </MotionPage>
                  </RequireDevTools>
                }
              />
              <Route
                path="/manual-aa"
                element={
                  <RequireDevTools>
                    <MotionPage>
                      <ManualCoveragePage />
                    </MotionPage>
                  </RequireDevTools>
                }
              />
              <Route
                path="/sr-preview"
                element={
                  <RequireSrPreview>
                    <MotionPage>
                      <SrPreviewPage />
                    </MotionPage>
                  </RequireSrPreview>
                }
              />
            </Routes>
          </main>
        </div>
      </ScanStatusProvider>
    </PageBackgroundProvider>
  );
}

export function AppShell() {
  return (
    <AuthProvider>
      <AppShellInner />
    </AuthProvider>
  );
}
