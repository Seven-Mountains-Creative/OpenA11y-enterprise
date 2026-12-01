/** Application roles — mirrored by Prisma `Role` enum. */
export const ROLES = [
  "SUPER_ADMIN",
  "DEVELOPMENT_TEAM",
  "SALES_MANAGER",
  "SALES_REPRESENTATIVE",
  "READ_ONLY_VIEWER",
] as const;

export type AppRole = (typeof ROLES)[number];

export const ROLE_LABELS: Record<AppRole, string> = {
  SUPER_ADMIN: "Super Admin",
  DEVELOPMENT_TEAM: "Development Team",
  SALES_MANAGER: "Sales Manager",
  SALES_REPRESENTATIVE: "Sales Representative",
  READ_ONLY_VIEWER: "Read-Only Viewer",
};

export type Permission =
  | "scan:create"
  | "scan:read"
  | "scan:read_all"
  | "report:read"
  | "user:invite"
  | "user:manage"
  | "website:manage"
  | "admin:system"
  | "sales:prospect"
  | "sales:prospect_team"
  | "sales:opportunity"
  | "sales:pricing_config"
  | "plesk:server:manage"
  | "plesk:inventory:read"
  | "plesk:inventory:manage"
  | "monitoring:manage"
  | "monitoring:read"
  | "remediation:manage"
  | "remediation:read";

const ALL: Permission[] = [
  "scan:create",
  "scan:read",
  "scan:read_all",
  "report:read",
  "user:invite",
  "user:manage",
  "website:manage",
  "admin:system",
  "sales:prospect",
  "sales:prospect_team",
  "sales:opportunity",
  "sales:pricing_config",
  "plesk:server:manage",
  "plesk:inventory:read",
  "plesk:inventory:manage",
  "monitoring:manage",
  "monitoring:read",
  "remediation:manage",
  "remediation:read",
];

const ROLE_PERMISSIONS: Record<AppRole, readonly Permission[]> = {
  SUPER_ADMIN: ALL,
  DEVELOPMENT_TEAM: [
    "scan:create",
    "scan:read",
    "scan:read_all",
    "report:read",
    "user:invite",
    "website:manage",
    "sales:prospect",
    "sales:prospect_team",
    "sales:opportunity",
    "sales:pricing_config",
    "plesk:inventory:read",
    "plesk:inventory:manage",
    "monitoring:manage",
    "monitoring:read",
    "remediation:manage",
    "remediation:read",
  ],
  SALES_MANAGER: [
    "scan:create",
    "scan:read",
    "scan:read_all",
    "report:read",
    "website:manage",
    "sales:prospect",
    "sales:prospect_team",
    "sales:opportunity",
    "monitoring:read",
    "remediation:read",
  ],
  SALES_REPRESENTATIVE: [
    "scan:create",
    "scan:read",
    "report:read",
    "sales:prospect",
    "sales:opportunity",
    "remediation:read",
  ],
  READ_ONLY_VIEWER: [
    "scan:read",
    "report:read",
    "plesk:inventory:read",
    "monitoring:read",
    "remediation:read",
  ],
};

export function roleHasPermission(role: AppRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function permissionsForRole(role: AppRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role] ?? [];
}
