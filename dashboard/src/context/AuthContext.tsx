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
import { apiGet, apiSend, userCan, type AuthUser } from "../lib/api.js";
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [providers, setProviders] = useState<ProvidersInfo | null>(null);

  const refresh = useCallback(async () => {
    await ensureCsrfToken();
    try {
      const [me, prov] = await Promise.all([
        apiGet<{ user: AuthUser }>("/api/v1/auth/me").catch(() => null),
        apiGet<ProvidersInfo>("/api/v1/auth/providers").catch(() => null),
      ]);
      setUser(me?.user ?? null);
      setProviders(prov);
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
    await ensureCsrfToken();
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
      await ensureCsrfToken();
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
