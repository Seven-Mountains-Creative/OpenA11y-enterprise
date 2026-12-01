import { useLayoutEffect, useRef } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import gsap from "gsap";
import { ROLE_LABELS } from "@global-wcag/shared";
import { MOTION, motionEnabled } from "../motion/theme.js";
import { BrandLogo } from "./BrandLogo.js";
import { ShellBackground } from "./ShellBackground.js";
import { ScanStatusProvider } from "../context/ScanStatusContext.js";
import { AuthProvider, useAuth } from "../context/AuthContext.js";
import { MotionPage } from "./MotionPage.js";
import { BRAND } from "../brand.js";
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

function navClass({ isActive }: { isActive: boolean }): string {
  return isActive ? "nav-link nav-link--active" : "nav-link";
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading, providers } = useAuth();
  if (loading) return <p className="muted">Loading…</p>;
  if (!user && !providers?.allowDevOpenAuth) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function AppShellInner() {
  const navRef = useRef<HTMLElement>(null);
  const brandRef = useRef<HTMLDivElement>(null);
  const { user, logout, can, loading, providers } = useAuth();

  useLayoutEffect(() => {
    if (!motionEnabled()) return;
    const nav = navRef.current;
    const brand = brandRef.current;
    const targets = [
      ...(brand ? [brand] : []),
      ...(nav ? Array.from(nav.querySelectorAll(".nav-link")) : []),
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
            {(can("sales:prospect") || can("sales:opportunity") || providers?.allowDevOpenAuth) && (
              <NavLink to="/sales" className={navClass}>
                Sales portal
              </NavLink>
            )}
            {(can("plesk:inventory:read") || providers?.allowDevOpenAuth) && (
              <NavLink to="/inventory" className={navClass}>
                Hosted sites
              </NavLink>
            )}
            {(can("monitoring:read") || providers?.allowDevOpenAuth) && (
              <NavLink to="/monitoring" className={navClass}>
                Monitoring
              </NavLink>
            )}
            {(can("remediation:read") || providers?.allowDevOpenAuth) && (
              <NavLink to="/remediation" className={navClass}>
                Remediation
              </NavLink>
            )}
            {(can("plesk:server:manage") || providers?.allowDevOpenAuth) && (
              <NavLink to="/admin/plesk" className={navClass}>
                Plesk servers
              </NavLink>
            )}
            {(can("user:manage") || providers?.allowDevOpenAuth) && (
              <NavLink to="/admin/markets" className={navClass}>
                Markets
              </NavLink>
            )}
            {(can("admin:system") || providers?.allowDevOpenAuth) && (
              <NavLink to="/admin/health" className={navClass}>
                Admin health
              </NavLink>
            )}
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

          <div className="session-box">
            {loading ? (
              <p className="muted-sm">Session…</p>
            ) : user ? (
              <>
                <p className="session-user">{user.name || user.email}</p>
                <p className="muted-sm">{ROLE_LABELS[user.role] ?? user.role}</p>
                <button type="button" className="btn-ghost" onClick={() => void logout()}>
                  Sign out
                </button>
              </>
            ) : (
              <>
                <p className="muted-sm">Not signed in</p>
                <NavLink to="/login" className="nav-link">
                  Sign in
                </NavLink>
              </>
            )}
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
            Enterprise API via Vite proxy. CSRF + session cookies for mutations.
          </p>
        </aside>
        <main className="main">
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
                <RequireAuth>
                  <MotionPage>
                    <HomePage />
                  </MotionPage>
                </RequireAuth>
              }
            />
            <Route
              path="/sales"
              element={
                <RequireAuth>
                  <MotionPage>
                    <SalesPortalPage />
                  </MotionPage>
                </RequireAuth>
              }
            />
            <Route
              path="/sales/opportunities/:opportunityId"
              element={
                <RequireAuth>
                  <MotionPage>
                    <SalesOpportunityPage />
                  </MotionPage>
                </RequireAuth>
              }
            />
            <Route
              path="/inventory"
              element={
                <RequireAuth>
                  <MotionPage>
                    <InventoryPage />
                  </MotionPage>
                </RequireAuth>
              }
            />
            <Route
              path="/monitoring"
              element={
                <RequireAuth>
                  <MotionPage>
                    <MonitoringPage />
                  </MotionPage>
                </RequireAuth>
              }
            />
            <Route
              path="/remediation"
              element={
                <RequireAuth>
                  <MotionPage>
                    <RemediationPage />
                  </MotionPage>
                </RequireAuth>
              }
            />
            <Route
              path="/admin/plesk"
              element={
                <RequireAuth>
                  <MotionPage>
                    <PleskServersPage />
                  </MotionPage>
                </RequireAuth>
              }
            />
            <Route
              path="/admin/markets"
              element={
                <RequireAuth>
                  <MotionPage>
                    <MarketsAdminPage />
                  </MotionPage>
                </RequireAuth>
              }
            />
            <Route
              path="/admin/health"
              element={
                <RequireAuth>
                  <MotionPage>
                    <AdminHealthPage />
                  </MotionPage>
                </RequireAuth>
              }
            />
            <Route
              path="/sites/:siteId"
              element={
                <RequireAuth>
                  <MotionPage>
                    <SitePage />
                  </MotionPage>
                </RequireAuth>
              }
            />
            <Route
              path="/compare"
              element={
                <RequireAuth>
                  <MotionPage>
                    <ComparePage />
                  </MotionPage>
                </RequireAuth>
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

export function AppShell() {
  return (
    <AuthProvider>
      <AppShellInner />
    </AuthProvider>
  );
}
