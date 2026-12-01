import type { NextFunction, Request, Response } from "express";
import type { ApiConfig } from "../config.js";

/**
 * Baseline security headers for the API (JSON API — restrictive CSP).
 * Dashboard Vite app serves its own HTML; API CSP blocks unexpected framing.
 */
export function createSecurityHeadersMiddleware(cfg: ApiConfig) {
  return function securityHeaders(_req: Request, res: Response, next: NextFunction) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("Cross-Origin-Resource-Policy", "same-site");
    // API responses are JSON; deny script execution if mistakenly rendered as HTML.
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
    );
    if (cfg.cookieSecure || cfg.isProd) {
      res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
    }
    next();
  };
}
