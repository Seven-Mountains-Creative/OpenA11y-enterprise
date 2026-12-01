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
    }
  }
}

export async function createSession(
  userId: string,
  cfg: ApiConfig,
  meta?: { userAgent?: string; ip?: string }
): Promise<string> {
  const token = randomToken(32);
  const tokenHash = sha256Hex(token);
  const expiresAt = new Date(Date.now() + cfg.sessionTtlDays * 24 * 60 * 60 * 1000);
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
  res.cookie(cfg.cookieName, token, {
    httpOnly: true,
    secure: cfg.cookieSecure,
    sameSite: cfg.isProd ? "lax" : "lax",
    path: "/",
    maxAge: cfg.sessionTtlDays * 24 * 60 * 60 * 1000,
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

export async function loadUserFromSessionToken(token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  const tokenHash = sha256Hex(token);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: true },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() < Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  if (!session.user.isActive) return null;
  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    role: session.user.role,
    isActive: session.user.isActive,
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
