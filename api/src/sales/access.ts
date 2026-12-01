import type { Prisma, Role } from "@global-wcag/database";
import { can } from "../auth/permissions.js";
import type { SessionUser } from "../auth/session.js";

/** Prisma where-clause: Sales Rep → own; Manager/Admin → team/market or all. */
export function prospectListWhere(user: SessionUser, marketIds: string[]): Prisma.ProspectWhereInput {
  if (user.id === "dev-open-auth") return {};
  if (can(user.role, "sales:prospect_team") || can(user.role, "admin:system")) {
    if (marketIds.length && user.role === ("SALES_MANAGER" as Role)) {
      return {
        OR: [{ ownerId: user.id }, { marketId: { in: marketIds } }],
      };
    }
    return {};
  }
  return { ownerId: user.id };
}

export function canAccessProspect(
  user: SessionUser,
  prospect: { ownerId: string | null; marketId: string | null },
  userMarketIds: string[]
): boolean {
  if (user.id === "dev-open-auth") return true;
  if (can(user.role, "admin:system") || can(user.role, "scan:read_all")) return true;
  if (prospect.ownerId === user.id) return true;
  if (can(user.role, "sales:prospect_team") && prospect.marketId && userMarketIds.includes(prospect.marketId)) {
    return true;
  }
  return false;
}
