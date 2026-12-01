/**
 * Google Workspace + Microsoft Entra ID OIDC (authorization code).
 * Dev mock path is clearly labeled and disabled unless SSO_DEV_MOCK=1 (non-production).
 */

export type SsoProviderId = "google" | "microsoft";

export interface SsoProfile {
  provider: SsoProviderId;
  providerAccountId: string;
  email: string;
  name?: string;
  emailVerified?: boolean;
}

export interface SsoProvider {
  id: SsoProviderId;
  isConfigured(): boolean;
  /** Real OIDC ready (credentials present and not mock-only). */
  isLive(): boolean;
  getAuthorizationUrl(state: string, codeChallenge?: string): string;
  exchangeCode(code: string, codeVerifier?: string): Promise<SsoProfile>;
}

function env(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v || undefined;
}

function envConfigured(...keys: string[]): boolean {
  return keys.every((k) => Boolean(env(k)));
}

function isProd(): boolean {
  return (process.env.NODE_ENV ?? "development") === "production";
}

/** DEV ONLY — labeled mock SSO. Never enabled in production. */
export function isSsoDevMockEnabled(): boolean {
  if (isProd()) return false;
  return process.env.SSO_DEV_MOCK === "1" || process.env.SSO_DEV_MOCK === "true";
}

async function fetchJson(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(url, init);
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    body = { raw: text };
  }
  if (!res.ok) {
    throw new Error(`SSO HTTP ${res.status}: ${typeof body.error === "string" ? body.error : text.slice(0, 200)}`);
  }
  return body;
}

export const googleSsoProvider: SsoProvider = {
  id: "google",
  isConfigured: () =>
    envConfigured("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI") || isSsoDevMockEnabled(),
  isLive: () => envConfigured("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI"),
  getAuthorizationUrl(state: string): string {
    if (!this.isLive()) {
      throw new Error("Google SSO credentials not configured (set GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI)");
    }
    const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    u.searchParams.set("client_id", env("GOOGLE_CLIENT_ID")!);
    u.searchParams.set("redirect_uri", env("GOOGLE_REDIRECT_URI")!);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("scope", "openid email profile");
    u.searchParams.set("state", state);
    u.searchParams.set("access_type", "online");
    u.searchParams.set("prompt", "select_account");
    const hd = env("GOOGLE_HOSTED_DOMAIN");
    if (hd) u.searchParams.set("hd", hd);
    return u.toString();
  },
  async exchangeCode(code: string): Promise<SsoProfile> {
    if (!this.isLive()) throw new Error("Google SSO credentials not configured");
    const body = new URLSearchParams({
      code,
      client_id: env("GOOGLE_CLIENT_ID")!,
      client_secret: env("GOOGLE_CLIENT_SECRET")!,
      redirect_uri: env("GOOGLE_REDIRECT_URI")!,
      grant_type: "authorization_code",
    });
    const token = await fetchJson("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const accessToken = String(token.access_token ?? "");
    if (!accessToken) throw new Error("Google token response missing access_token");
    const profile = await fetchJson("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const email = String(profile.email ?? "")
      .trim()
      .toLowerCase();
    if (!email) throw new Error("Google profile missing email");
    return {
      provider: "google",
      providerAccountId: String(profile.sub ?? email),
      email,
      name: typeof profile.name === "string" ? profile.name : undefined,
      emailVerified: profile.email_verified === true,
    };
  },
};

export const microsoftSsoProvider: SsoProvider = {
  id: "microsoft",
  isConfigured: () =>
    envConfigured("MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET", "MICROSOFT_REDIRECT_URI") ||
    isSsoDevMockEnabled(),
  isLive: () => envConfigured("MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET", "MICROSOFT_REDIRECT_URI"),
  getAuthorizationUrl(state: string): string {
    if (!this.isLive()) {
      throw new Error("Microsoft SSO credentials not configured");
    }
    const tenant = env("MICROSOFT_TENANT_ID") ?? "common";
    const u = new URL(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`);
    u.searchParams.set("client_id", env("MICROSOFT_CLIENT_ID")!);
    u.searchParams.set("redirect_uri", env("MICROSOFT_REDIRECT_URI")!);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("response_mode", "query");
    u.searchParams.set("scope", "openid profile email offline_access User.Read");
    u.searchParams.set("state", state);
    return u.toString();
  },
  async exchangeCode(code: string): Promise<SsoProfile> {
    if (!this.isLive()) throw new Error("Microsoft SSO credentials not configured");
    const tenant = env("MICROSOFT_TENANT_ID") ?? "common";
    const body = new URLSearchParams({
      code,
      client_id: env("MICROSOFT_CLIENT_ID")!,
      client_secret: env("MICROSOFT_CLIENT_SECRET")!,
      redirect_uri: env("MICROSOFT_REDIRECT_URI")!,
      grant_type: "authorization_code",
      scope: "openid profile email User.Read",
    });
    const token = await fetchJson(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const accessToken = String(token.access_token ?? "");
    if (!accessToken) throw new Error("Microsoft token response missing access_token");
    const profile = await fetchJson("https://graph.microsoft.com/v1.0/me", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const email = String(profile.mail ?? profile.userPrincipalName ?? "")
      .trim()
      .toLowerCase();
    if (!email) throw new Error("Microsoft profile missing email");
    return {
      provider: "microsoft",
      providerAccountId: String(profile.id ?? email),
      email,
      name: typeof profile.displayName === "string" ? profile.displayName : undefined,
      emailVerified: true,
    };
  },
};

export const ssoProviders: SsoProvider[] = [googleSsoProvider, microsoftSsoProvider];

export function getSsoProvider(id: string): SsoProvider | undefined {
  return ssoProviders.find((p) => p.id === id);
}

export function ssoStatus(): Record<
  SsoProviderId,
  { configured: boolean; ready: boolean; mode: "live" | "dev-mock" | "off" }
> {
  const mock = isSsoDevMockEnabled();
  return {
    google: {
      configured: googleSsoProvider.isConfigured(),
      ready: googleSsoProvider.isLive() || mock,
      mode: googleSsoProvider.isLive() ? "live" : mock ? "dev-mock" : "off",
    },
    microsoft: {
      configured: microsoftSsoProvider.isConfigured(),
      ready: microsoftSsoProvider.isLive() || mock,
      mode: microsoftSsoProvider.isLive() ? "live" : mock ? "dev-mock" : "off",
    },
  };
}

/**
 * DEV MOCK ONLY — synthesizes a profile without calling IdP.
 * Requires SSO_DEV_MOCK=1 and non-production. Clearly labeled in responses.
 */
export function mockSsoProfile(provider: SsoProviderId, email: string, name?: string): SsoProfile {
  if (!isSsoDevMockEnabled()) {
    throw new Error("SSO_DEV_MOCK is not enabled (dev-only)");
  }
  const normalized = email.trim().toLowerCase();
  if (!normalized.includes("@")) throw new Error("mock SSO requires a valid email");
  return {
    provider,
    providerAccountId: `dev-mock:${provider}:${normalized}`,
    email: normalized,
    name: name ?? `Dev Mock (${provider})`,
    emailVerified: true,
  };
}
