import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Permission } from "@global-wcag/shared";
import { apiGet, apiRoot, apiSend, userCan, type AuthUser } from "../lib/api.js";
import { ensureCsrfToken } from "../lib/scanner.js";

interface ProvidersInfo {
  localPassword: boolean;
  invitationOnly: boolean;
  allowDevOpenAuth?: boolean;
  ssoDevMock?: boolean;
  sso: Record<string, { configured: boolean; ready: boolean; mode: string }>;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  providers: ProvidersInfo | null;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  can: (permission: Permission) => boolean;
  ssoStartUrl: (provider: "google" | "microsoft") => string;
  devMockSso: (provider: "google" | "microsoft", email: string, name?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Fetch /me without treating network blips as logout. */
async function fetchSessionUser(): Promise<
  { kind: "ok"; user: AuthUser } | { kind: "unauthenticated" } | { kind: "transient" }
> {
  try {
    const res = await fetch(`${apiRoot()}/api/v1/auth/me`, { credentials: "include" });
    if (res.status === 401) return { kind: "unauthenticated" };
    if (!res.ok) return { kind: "transient" };
    const data = (await res.json()) as { user?: AuthUser };
    if (!data.user) return { kind: "unauthenticated" };
    return { kind: "ok", user: data.user };
  } catch {
    return { kind: "transient" };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [providers, setProviders] = useState<ProvidersInfo | null>(null);

  const refresh = useCallback(async () => {
    await ensureCsrfToken();
    try {
      const [me, prov] = await Promise.all([
        fetchSessionUser(),
        apiGet<ProvidersInfo>("/api/v1/auth/providers").catch(() => null),
      ]);
      if (me.kind === "ok") {
        setUser(me.user);
      } else if (me.kind === "unauthenticated") {
        setUser(null);
      }
      // transient: keep previous user (stay signed in through blips / API restarts mid-refresh)
      if (prov) setProviders(prov);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await apiSend<{ user: AuthUser }>("POST", "/api/v1/auth/login", { email, password });
    setUser(data.user);
    await ensureCsrfToken(true);
  }, []);

  const logout = useCallback(async () => {
    await apiSend("POST", "/api/v1/auth/logout", {}).catch(() => {});
    setUser(null);
  }, []);

  const devMockSso = useCallback(
    async (provider: "google" | "microsoft", email: string, name?: string) => {
      const data = await apiSend<{ user: AuthUser }>("POST", `/api/v1/auth/oauth/${provider}/dev-mock`, {
        email,
        name,
      });
      setUser(data.user);
      await ensureCsrfToken(true);
    },
    []
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      providers,
      refresh,
      login,
      logout,
      can: (p) => userCan(user, p),
      ssoStartUrl: (provider) => `/api/v1/auth/oauth/${provider}/start`,
      devMockSso,
    }),
    [user, loading, providers, refresh, login, logout, devMockSso]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth requires AuthProvider");
  return ctx;
}
