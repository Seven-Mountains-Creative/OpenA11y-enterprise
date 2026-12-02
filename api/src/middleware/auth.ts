import type { NextFunction, Request, Response } from "express";
import type { Permission } from "@global-wcag/shared";
import { can } from "../auth/permissions.js";
import {
  loadUserFromSessionToken,
  readSessionToken,
  setSessionCookie,
  type SessionUser,
} from "../auth/session.js";
import type { ApiConfig } from "../config.js";

export function createAuthMiddleware(cfg: ApiConfig) {
  return async function attachUser(req: Request, res: Response, next: NextFunction) {
    try {
      const token = readSessionToken(req, cfg);
      req.sessionToken = token;
      const loaded = await loadUserFromSessionToken(token, cfg);
      req.user = loaded.user ?? undefined;
      req.sessionCookieShouldRefresh = loaded.shouldRefreshCookie;
      /** Sliding cookie Max-Age so active users are not surprised by an expired browser cookie. */
      if (loaded.user && loaded.shouldRefreshCookie && token) {
        setSessionCookie(res, token, cfg);
      }
      next();
    } catch (e) {
      next(e);
    }
  };
}

export function requireAuth(cfg: ApiConfig) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.user) {
      next();
      return;
    }
    if (cfg.allowDevOpenAuth) {
      // Synthetic read-write user for local UI without login — never in production.
      const devUser: SessionUser = {
        id: "dev-open-auth",
        email: "dev@localhost",
        name: "Dev Open Auth",
        role: "DEVELOPMENT_TEAM",
        isActive: true,
      };
      req.user = devUser;
      next();
      return;
    }
    res.status(401).json({ error: "Authentication required" });
  };
}

export function requirePermission(permission: Permission, cfg: ApiConfig) {
  const auth = requireAuth(cfg);
  return (req: Request, res: Response, next: NextFunction) => {
    auth(req, res, () => {
      if (!req.user) {
        res.status(401).json({ error: "Authentication required" });
        return;
      }
      if (req.user.id === "dev-open-auth" && cfg.allowDevOpenAuth) {
        next();
        return;
      }
      if (!can(req.user.role, permission)) {
        res.status(403).json({ error: `Missing permission: ${permission}` });
        return;
      }
      next();
    });
  };
}
