import type { Role } from "@global-wcag/database";
import { roleHasPermission, type AppRole, type Permission } from "@global-wcag/shared";

export function asAppRole(role: Role): AppRole {
  return role as AppRole;
}

export function can(role: Role, permission: Permission): boolean {
  return roleHasPermission(asAppRole(role), permission);
}
