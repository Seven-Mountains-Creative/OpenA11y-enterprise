import { prisma, type Prisma } from "@global-wcag/database";
import type { Request } from "express";
import { log, redactForLog } from "./log.js";

export type AuditAction =
  | "auth.login"
  | "auth.login_failed"
  | "auth.logout"
  | "auth.invite"
  | "auth.accept_invite"
  | "scan.create"
  | "scan.report_download"
  | "sales.scan_create"
  | "sales.scan_rescan"
  | "sales.report_read"
  | "plesk.server_upsert"
  | "plesk.sync"
  | "monitoring.config"
  | "monitoring.run"
  | "monitoring.cancel"
  | "monitoring.consolidate_domains"
  | "remediation.update"
  | "remediation.verify_scan"
  | "admin.role_change"
  | "user.market_assign";

export async function writeAudit(opts: {
  action: AuditAction;
  req?: Request;
  actorId?: string | null;
  actorEmail?: string | null;
  targetType?: string;
  targetId?: string;
  meta?: Record<string, unknown>;
}): Promise<void> {
  const actorId =
    opts.actorId ??
    (opts.req?.user?.id && opts.req.user.id !== "dev-open-auth" ? opts.req.user.id : null);
  const actorEmail = opts.actorEmail ?? opts.req?.user?.email ?? null;
  const meta = (redactForLog(opts.meta ?? {}) ?? {}) as Prisma.InputJsonValue;

  try {
    await prisma.auditLog.create({
      data: {
        action: opts.action,
        actorId,
        actorEmail,
        ip: opts.req?.ip ?? null,
        userAgent: opts.req?.header("user-agent")?.slice(0, 500) ?? null,
        targetType: opts.targetType ?? null,
        targetId: opts.targetId ?? null,
        metaJson: meta,
      },
    });
  } catch (e) {
    // Never fail the primary request because audit write failed.
    log("warn", "audit_write_failed", {
      action: opts.action,
      error: e instanceof Error ? e.message : String(e),
    });
  }
}
