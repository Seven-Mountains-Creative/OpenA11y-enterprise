import { Router } from "express";
import bcrypt from "bcryptjs";
import { prisma, Role } from "@global-wcag/database";
import { ROLES, type AppRole } from "@global-wcag/shared";
import { z } from "zod";
import { can } from "../auth/permissions.js";
import { loginOrLinkSsoProfile } from "../auth/sso-login.js";
import {
  getSsoProvider,
  isSsoDevMockEnabled,
  mockSsoProfile,
  ssoStatus,
  type SsoProviderId,
} from "../auth/sso-providers.js";
import {
  clearSessionCookie,
  createSession,
  destroySession,
  publicUser,
  setSessionCookie,
} from "../auth/session.js";
import type { ApiConfig } from "../config.js";
import { randomToken, sha256Hex } from "../crypto.js";
import { writeAudit } from "../lib/audit.js";
import { issueCsrfToken } from "../middleware/csrf.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const acceptInviteSchema = z.object({
  token: z.string().min(10),
  password: z.string().min(12),
  name: z.string().min(1).max(120).optional(),
});

const inviteSchema = z.object({
  email: z.string().email(),
  role: z.enum(ROLES as unknown as [AppRole, ...AppRole[]]),
});

const SSO_STATE_COOKIE = "oa_oauth_state";

function allowInviteTokenInResponse(cfg: ApiConfig): boolean {
  if (cfg.isProd) return false;
  return (
    process.env.ALLOW_INVITE_TOKEN_IN_RESPONSE === "1" ||
    process.env.ALLOW_INVITE_TOKEN_IN_RESPONSE === "true" ||
    cfg.allowDevOpenAuth
  );
}

export function authRoutes(cfg: ApiConfig): Router {
  const router = Router();

  router.get("/csrf", (_req, res) => {
    const token = issueCsrfToken(res, cfg);
    res.json({ csrfToken: token, headerName: "X-CSRF-Token", cookieName: "oa_csrf" });
  });

  router.get("/providers", (_req, res) => {
    res.json({
      localPassword: true,
      invitationOnly: true,
      sso: ssoStatus(),
      ssoDevMock: isSsoDevMockEnabled(),
      allowDevOpenAuth: cfg.allowDevOpenAuth,
      note: cfg.allowDevOpenAuth
        ? "DEV ONLY: ALLOW_DEV_OPEN_AUTH is enabled — never use in production"
        : undefined,
    });
  });

  router.get("/me", requireAuth(cfg), (req, res) => {
    res.json({ user: publicUser(req.user!) });
  });

  router.post("/login", async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid email or password payload" });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user?.passwordHash || !user.isActive) {
      await writeAudit({ action: "auth.login_failed", req, actorEmail: email, meta: { reason: "missing_or_inactive" } });
      res.status(401).json({ error: "Invalid credentials" });
      return;
    }
    const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!ok) {
      await writeAudit({ action: "auth.login_failed", req, actorEmail: email, meta: { reason: "bad_password" } });
      res.status(401).json({ error: "Invalid credentials" });
      return;
    }
    const token = await createSession(user.id, cfg, {
      userAgent: req.header("user-agent") ?? undefined,
      ip: req.ip,
    });
    setSessionCookie(res, token, cfg);
    issueCsrfToken(res, cfg);
    await writeAudit({ action: "auth.login", req, actorId: user.id, actorEmail: user.email });
    res.json({
      user: publicUser(user),
      sessionToken: token,
    });
  });

  router.post("/logout", async (req, res) => {
    await writeAudit({ action: "auth.logout", req });
    await destroySession(req.sessionToken);
    clearSessionCookie(res, cfg);
    res.json({ ok: true });
  });

  /** Create invitation — no public registration. Raw accept token never returned in production. */
  router.post("/invitations", requirePermission("user:invite", cfg), async (req, res) => {
    const parsed = inviteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid invitation payload", details: parsed.error.flatten() });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({ error: "User already exists" });
      return;
    }
    const rawToken = randomToken(24);
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const invitation = await prisma.invitation.create({
      data: {
        email,
        role: parsed.data.role as Role,
        tokenHash,
        expiresAt,
        invitedById: req.user?.id === "dev-open-auth" ? null : req.user?.id,
      },
    });

    await writeAudit({
      action: "auth.invite",
      req,
      targetType: "invitation",
      targetId: invitation.id,
      meta: { email, role: invitation.role },
    });

    const base = {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
      acceptPath: `/api/v1/auth/accept-invitation`,
      delivery:
        "Invitation stored hashed. Deliver the accept token out-of-band (email Phase 5) or regenerate via admin endpoint.",
    };

    if (allowInviteTokenInResponse(cfg)) {
      res.status(201).json({
        ...base,
        acceptToken: rawToken,
        warning: "DEV ONLY: acceptToken included because ALLOW_INVITE_TOKEN_IN_RESPONSE or ALLOW_DEV_OPEN_AUTH",
      });
      return;
    }

    res.status(201).json({
      ...base,
      acceptToken: undefined,
      adminHint:
        "POST /api/v1/auth/invitations/:id/regenerate-token to obtain a one-time accept token (requires user:invite).",
    });
  });

  /**
   * Admin retrieval: rotate invitation token and return the new raw token once.
   * Previous hash is invalidated. Production-safe alternative to echoing tokens on create.
   */
  router.post(
    "/invitations/:id/regenerate-token",
    requirePermission("user:invite", cfg),
    async (req, res) => {
      const invitation = await prisma.invitation.findUnique({ where: { id: req.params.id } });
      if (!invitation || invitation.acceptedAt) {
        res.status(404).json({ error: "Invitation not found or already accepted" });
        return;
      }
      if (invitation.expiresAt.getTime() < Date.now()) {
        res.status(400).json({ error: "Invitation expired; create a new invitation" });
        return;
      }
      const rawToken = randomToken(24);
      const tokenHash = sha256Hex(rawToken);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await prisma.invitation.update({
        where: { id: invitation.id },
        data: { tokenHash, expiresAt },
      });
      res.json({
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        expiresAt,
        acceptToken: rawToken,
        note: "One-time reveal after regenerate. Store securely; not logged by the API.",
      });
    }
  );

  router.post("/accept-invitation", async (req, res) => {
    const parsed = acceptInviteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid accept payload", details: parsed.error.flatten() });
      return;
    }
    const tokenHash = sha256Hex(parsed.data.token);
    const invitation = await prisma.invitation.findUnique({ where: { tokenHash } });
    if (!invitation || invitation.acceptedAt || invitation.expiresAt.getTime() < Date.now()) {
      res.status(400).json({ error: "Invitation invalid or expired" });
      return;
    }
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: invitation.email,
          name: parsed.data.name,
          passwordHash,
          role: invitation.role,
          emailVerified: new Date(),
        },
      });
      await tx.invitation.update({
        where: { id: invitation.id },
        data: { acceptedAt: new Date() },
      });
      return created;
    });
    const sessionToken = await createSession(user.id, cfg, {
      userAgent: req.header("user-agent") ?? undefined,
      ip: req.ip,
    });
    setSessionCookie(res, sessionToken, cfg);
    issueCsrfToken(res, cfg);
    await writeAudit({
      action: "auth.accept_invite",
      req,
      actorId: user.id,
      actorEmail: user.email,
      meta: { role: user.role },
    });
    res.status(201).json({ user: publicUser(user), sessionToken });
  });

  // --- OIDC start ---
  router.get("/oauth/:provider/start", (req, res) => {
    const provider = getSsoProvider(req.params.provider);
    if (!provider) {
      res.status(404).json({ error: "Unknown SSO provider" });
      return;
    }
    if (!provider.isLive() && !isSsoDevMockEnabled()) {
      res.status(503).json({
        error: `${provider.id} SSO not configured`,
        hint: "Set provider credentials or SSO_DEV_MOCK=1 in development",
      });
      return;
    }
    if (!provider.isLive() && isSsoDevMockEnabled()) {
      res.status(400).json({
        error: "Provider is in DEV MOCK mode — use POST /api/v1/auth/oauth/:provider/dev-mock",
        mode: "dev-mock",
      });
      return;
    }
    const state = randomToken(16);
    res.cookie(SSO_STATE_COOKIE, `${provider.id}:${state}`, {
      httpOnly: true,
      secure: cfg.cookieSecure,
      sameSite: "lax",
      path: "/",
      maxAge: 10 * 60 * 1000,
    });
    try {
      res.redirect(provider.getAuthorizationUrl(state));
    } catch (e) {
      res.status(503).json({ error: e instanceof Error ? e.message : String(e) });
    }
  });

  router.get("/oauth/:provider/callback", async (req, res) => {
    const providerId = req.params.provider as SsoProviderId;
    const provider = getSsoProvider(providerId);
    if (!provider?.isLive()) {
      res.status(503).send("SSO provider not configured");
      return;
    }
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    const expected = req.cookies?.[SSO_STATE_COOKIE];
    res.clearCookie(SSO_STATE_COOKIE, { path: "/" });
    if (!code || !state || expected !== `${providerId}:${state}`) {
      res.status(400).send("Invalid OAuth state");
      return;
    }
    try {
      const profile = await provider.exchangeCode(code);
      const user = await loginOrLinkSsoProfile(profile);
      const sessionToken = await createSession(user.id, cfg, {
        userAgent: req.header("user-agent") ?? undefined,
        ip: req.ip,
      });
      setSessionCookie(res, sessionToken, cfg);
      issueCsrfToken(res, cfg);
      const redirectTo = process.env.OAUTH_SUCCESS_REDIRECT ?? "http://localhost:5173/";
      res.redirect(redirectTo);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const fail = process.env.OAUTH_FAILURE_REDIRECT ?? "http://localhost:5173/?sso_error=1";
      const u = new URL(fail);
      u.searchParams.set("error", msg.slice(0, 180));
      res.redirect(u.toString());
    }
  });

  /**
   * DEV MOCK SSO — clearly labeled. Disabled in production.
   * Body: { email, name? }. User must exist or have a pending invitation.
   */
  router.post("/oauth/:provider/dev-mock", async (req, res) => {
    if (!isSsoDevMockEnabled()) {
      res.status(403).json({
        error: "SSO_DEV_MOCK is disabled",
        note: "Dev-only. Set SSO_DEV_MOCK=1 in non-production to use mock IdP.",
      });
      return;
    }
    const providerId = req.params.provider as SsoProviderId;
    if (providerId !== "google" && providerId !== "microsoft") {
      res.status(404).json({ error: "Unknown provider" });
      return;
    }
    const email = typeof req.body?.email === "string" ? req.body.email : "";
    const name = typeof req.body?.name === "string" ? req.body.name : undefined;
    try {
      const profile = mockSsoProfile(providerId, email, name);
      const user = await loginOrLinkSsoProfile(profile);
      const sessionToken = await createSession(user.id, cfg, {
        userAgent: req.header("user-agent") ?? undefined,
        ip: req.ip,
      });
      setSessionCookie(res, sessionToken, cfg);
      issueCsrfToken(res, cfg);
      res.json({
        mode: "dev-mock",
        warning: "DEV MOCK SSO — not a real IdP assertion",
        user: publicUser(user),
        sessionToken,
      });
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : String(e), mode: "dev-mock" });
    }
  });

  return router;
}
