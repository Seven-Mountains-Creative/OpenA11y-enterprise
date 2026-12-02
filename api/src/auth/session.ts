import type { Request, Response } from "express";
import { prisma, type Role, type User } from "@global-wcag/database";
import type { ApiConfig } from "../config.js";
import { randomToken, sha256Hex } from "../crypto.js";

export type SessionUser = Pick<User, "id" | "email" | "name" | "role" | "isActive">;

declare global {
  namespace Express {
    interface Request {
      user?: SessionUser;
      sessionToken?: string;
      /** Set when DB session expiry was extended — middleware should refresh cookie Max-Age. */
      sessionCookieShouldRefresh?: boolean;
    }
  }
}

function ttlMs(cfg: ApiConfig): number {
  return cfg.sessionTtlDays * 24 * 60 * 60 * 1000;
}

export async function createSession(
  userId: string,
  cfg: ApiConfig,
  meta?: { userAgent?: string; ip?: string }
): Promise<string> {
  const token = randomToken(32);
  const tokenHash = sha256Hex(token);
  const expiresAt = new Date(Date.now() + ttlMs(cfg));
  await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      userAgent: meta?.userAgent?.slice(0, 512),
      ip: meta?.ip?.slice(0, 64),
    },
  });
  return token;
}

export function setSessionCookie(res: Response, token: string, cfg: ApiConfig): void {
  const maxAge = ttlMs(cfg);
  res.cookie(cfg.cookieName, token, {
    httpOnly: true,
    secure: cfg.cookieSecure,
    sameSite: "lax",
    path: "/",
    maxAge,
    /** Explicit Expires helps some browsers treat the cookie as persistent (not session-only). */
    expires: new Date(Date.now() + maxAge),
  });
}

export function clearSessionCookie(res: Response, cfg: ApiConfig): void {
  res.clearCookie(cfg.cookieName, {
    httpOnly: true,
    secure: cfg.cookieSecure,
    sameSite: "lax",
    path: "/",
  });
}

/**
 * Resolve user from opaque session token.
 * Sliding renewal: when less than half the configured TTL remains, extend DB expiry
 * and signal the caller to re-issue the cookie Max-Age.
 */
export async function loadUserFromSessionToken(
  token: string | undefined,
  cfg?: ApiConfig
): Promise<{ user: SessionUser | null; shouldRefreshCookie: boolean }> {
  if (!token) return { user: null, shouldRefreshCookie: false };
  const tokenHash = sha256Hex(token);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: true },
  });
  if (!session) return { user: null, shouldRefreshCookie: false };
  if (session.expiresAt.getTime() < Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return { user: null, shouldRefreshCookie: false };
  }
  if (!session.user.isActive) return { user: null, shouldRefreshCookie: false };

  let shouldRefreshCookie = false;
  if (cfg) {
    const remaining = session.expiresAt.getTime() - Date.now();
    const half = ttlMs(cfg) / 2;
    if (remaining < half) {
      const expiresAt = new Date(Date.now() + ttlMs(cfg));
      await prisma.session.update({ where: { id: session.id }, data: { expiresAt } }).catch(() => {});
      shouldRefreshCookie = true;
    }
  }

  return {
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      role: session.user.role,
      isActive: session.user.isActive,
    },
    shouldRefreshCookie,
  };
}

export async function destroySession(token: string | undefined): Promise<void> {
  if (!token) return;
  const tokenHash = sha256Hex(token);
  await prisma.session.deleteMany({ where: { tokenHash } });
}

export function publicUser(user: SessionUser): {
  id: string;
  email: string;
  name: string | null;
  role: Role;
} {
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

export function readSessionToken(req: Request, cfg: ApiConfig): string | undefined {
  const fromCookie = req.cookies?.[cfg.cookieName];
  if (typeof fromCookie === "string" && fromCookie) return fromCookie;
  const auth = req.header("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim() || undefined;
  }
  return undefined;
}
