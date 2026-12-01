import type { NextFunction, Request, Response } from "express";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { ApiConfig } from "../config.js";
import { randomToken } from "../crypto.js";

const CSRF_COOKIE = "oa_csrf";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function sign(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export function issueCsrfToken(res: Response, cfg: ApiConfig): string {
  const token = randomToken(24);
  const signed = `${token}.${sign(token, cfg.sessionSecret)}`;
  res.cookie(CSRF_COOKIE, signed, {
    httpOnly: false, // double-submit: JS / header must read it
    secure: cfg.cookieSecure,
    sameSite: "lax",
    path: "/",
    maxAge: cfg.sessionTtlDays * 24 * 60 * 60 * 1000,
  });
  return signed;
}

function readCookieToken(req: Request): string | undefined {
  const v = req.cookies?.[CSRF_COOKIE];
  return typeof v === "string" && v.includes(".") ? v : undefined;
}

function validSignedToken(signed: string, secret: string): boolean {
  const i = signed.lastIndexOf(".");
  if (i <= 0) return false;
  const token = signed.slice(0, i);
  const mac = signed.slice(i + 1);
  const expected = sign(token, secret);
  return safeEqual(mac, expected);
}

/**
 * CSRF for cookie-authenticated mutating requests (double-submit cookie).
 * Bearer session tokens skip CSRF (non-browser / API clients).
 * OAuth callback routes should be mounted outside this middleware or excluded.
 */
export function createCsrfMiddleware(cfg: ApiConfig) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (SAFE_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    // OAuth callbacks use provider redirects — no CSRF header available.
    if (req.path.startsWith("/api/v1/auth/oauth/")) {
      next();
      return;
    }

    const auth = req.header("authorization");
    if (auth?.toLowerCase().startsWith("bearer ")) {
      next();
      return;
    }

    // No session cookie → nothing to CSRF-protect (auth will 401 separately).
    const sessionCookie = req.cookies?.[cfg.cookieName];
    if (!sessionCookie) {
      next();
      return;
    }

    const header = req.header("x-csrf-token") ?? req.header("x-xsrf-token") ?? "";
    const cookieToken = readCookieToken(req);
    if (!cookieToken || !header || !safeEqual(cookieToken, header)) {
      res.status(403).json({
        error: "CSRF validation failed",
        hint: "GET /api/v1/auth/csrf then send X-CSRF-Token matching oa_csrf cookie",
      });
      return;
    }
    if (!validSignedToken(cookieToken, cfg.sessionSecret)) {
      res.status(403).json({ error: "CSRF token invalid or tampered" });
      return;
    }
    next();
  };
}

export { CSRF_COOKIE };
