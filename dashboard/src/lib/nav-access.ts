import type { Permission } from "@global-wcag/shared";

type CanFn = (p: Permission) => boolean;

export type NavAccessOpts = {
  can: CanFn;
  allowDevOpenAuth?: boolean;
  /**
   * True when a real signed-in user cookie/session is present.
   * Open-auth elevates only for unauthenticated local demos — never for real roles.
   */
  hasRealUser?: boolean;
};

/** Dev open-auth bypass applies only when nobody is signed in. */
function open(opts: NavAccessOpts): boolean {
  return Boolean(opts.allowDevOpenAuth) && !opts.hasRealUser;
}

/** Sales portal + opportunities */
export function canAccessSales(opts: NavAccessOpts): boolean {
  return open(opts) || opts.can("sales:prospect") || opts.can("sales:opportunity");
}

/**
 * Overview scanner, sample site, compare, manual AA —
 * platform/dev tooling (not the sales URL→scan journey).
 */
export function canAccessDevTools(opts: NavAccessOpts): boolean {
  return (
    open(opts) ||
    opts.can("website:manage") ||
    opts.can("admin:system") ||
    opts.can("scan:read_all") ||
    opts.can("plesk:inventory:manage")
  );
}

export function canAccessInventory(opts: NavAccessOpts): boolean {
  return open(opts) || opts.can("plesk:inventory:read");
}

export function canAccessMonitoring(opts: NavAccessOpts): boolean {
  return open(opts) || opts.can("monitoring:read");
}

export function canAccessRemediation(opts: NavAccessOpts): boolean {
  return open(opts) || opts.can("remediation:read");
}

export function canAccessPleskAdmin(opts: NavAccessOpts): boolean {
  return open(opts) || opts.can("plesk:server:manage");
}

export function canAccessMarkets(opts: NavAccessOpts): boolean {
  return open(opts) || opts.can("user:manage");
}

export function canAccessAdminHealth(opts: NavAccessOpts): boolean {
  return open(opts) || opts.can("admin:system");
}

/**
 * Screen reader / a11y-tree preview — side nav under Developer tools when that section is shown;
 * otherwise via sales result deep links / `/sr-preview` for roles that can scan or read reports.
 */
export function canAccessSrPreview(opts: NavAccessOpts): boolean {
  return (
    open(opts) ||
    canAccessDevTools(opts) ||
    opts.can("scan:create") ||
    (opts.can("report:read") && (opts.can("sales:prospect") || opts.can("sales:opportunity")))
  );
}

export function canAccessPlatformSection(opts: NavAccessOpts): boolean {
  // Sales may have remediation:read — that alone must not open Workspace/Admin/Dev sections.
  const remediationWithOps =
    canAccessRemediation(opts) &&
    (canAccessDevTools(opts) || canAccessInventory(opts) || canAccessMonitoring(opts));
  return (
    canAccessDevTools(opts) ||
    canAccessInventory(opts) ||
    canAccessMonitoring(opts) ||
    remediationWithOps ||
    canAccessPleskAdmin(opts) ||
    canAccessMarkets(opts) ||
    canAccessAdminHealth(opts)
  );
}

/** Post-login landing when `/` is not available to the role. */
export function defaultAuthenticatedPath(opts: NavAccessOpts): string {
  if (canAccessDevTools(opts)) return "/";
  if (canAccessSales(opts)) return "/sales";
  if (canAccessInventory(opts)) return "/inventory";
  if (canAccessMonitoring(opts)) return "/monitoring";
  if (canAccessRemediation(opts)) return "/remediation";
  return "/login";
}
