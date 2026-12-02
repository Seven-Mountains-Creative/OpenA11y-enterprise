import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.js";
import { ForbiddenPage } from "./ForbiddenPage.js";
import {
  canAccessAdminHealth,
  canAccessDevTools,
  canAccessInventory,
  canAccessMarkets,
  canAccessMonitoring,
  canAccessPleskAdmin,
  canAccessRemediation,
  canAccessSales,
  canAccessSrPreview,
  defaultAuthenticatedPath,
  type NavAccessOpts,
} from "../lib/nav-access.js";

function useAccessOpts(): NavAccessOpts & { loading: boolean; authed: boolean } {
  const { user, loading, can, providers } = useAuth();
  const hasRealUser = Boolean(user) && user?.id !== "dev-open-auth";
  return {
    loading,
    authed: Boolean(user) || Boolean(providers?.allowDevOpenAuth),
    can,
    allowDevOpenAuth: providers?.allowDevOpenAuth,
    hasRealUser,
  };
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { loading, authed } = useAccessOpts();
  if (loading) return <p className="muted">Loading…</p>;
  if (!authed) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

type GateProps = {
  children: ReactNode;
  allow: (opts: NavAccessOpts) => boolean;
  /** Soft redirect when the user has a better home (e.g. sales-only on `/`). */
  redirectHome?: boolean;
};

function RequireGate({ children, allow, redirectHome }: GateProps) {
  const opts = useAccessOpts();
  if (opts.loading) return <p className="muted">Loading…</p>;
  if (!opts.authed) return <Navigate to="/login" replace />;
  if (!allow(opts)) {
    if (redirectHome) {
      return <Navigate to={defaultAuthenticatedPath(opts)} replace />;
    }
    return <ForbiddenPage />;
  }
  return <>{children}</>;
}

export function RequireSales({ children }: { children: ReactNode }) {
  return <RequireGate allow={canAccessSales}>{children}</RequireGate>;
}

export function RequireDevTools({ children, redirectHome }: { children: ReactNode; redirectHome?: boolean }) {
  return (
    <RequireGate allow={canAccessDevTools} redirectHome={redirectHome}>
      {children}
    </RequireGate>
  );
}

export function RequireInventory({ children }: { children: ReactNode }) {
  return <RequireGate allow={canAccessInventory}>{children}</RequireGate>;
}

export function RequireMonitoring({ children }: { children: ReactNode }) {
  return <RequireGate allow={canAccessMonitoring}>{children}</RequireGate>;
}

export function RequireRemediation({ children }: { children: ReactNode }) {
  return <RequireGate allow={canAccessRemediation}>{children}</RequireGate>;
}

export function RequirePleskAdmin({ children }: { children: ReactNode }) {
  return <RequireGate allow={canAccessPleskAdmin}>{children}</RequireGate>;
}

export function RequireMarkets({ children }: { children: ReactNode }) {
  return <RequireGate allow={canAccessMarkets}>{children}</RequireGate>;
}

export function RequireAdminHealth({ children }: { children: ReactNode }) {
  return <RequireGate allow={canAccessAdminHealth}>{children}</RequireGate>;
}

export function RequireSrPreview({ children }: { children: ReactNode }) {
  return <RequireGate allow={canAccessSrPreview}>{children}</RequireGate>;
}
