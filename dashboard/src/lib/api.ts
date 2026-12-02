import type { AppRole, Permission } from "@global-wcag/shared";
import { roleHasPermission } from "@global-wcag/shared";
import { clearCsrfToken, ensureCsrfToken } from "./scanner.js";

const base = (import.meta.env.VITE_SCANNER_URL as string | undefined) ?? "";

export function apiRoot(): string {
  return base.replace(/\/$/, "");
}

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  role: AppRole;
}

export function userCan(user: AuthUser | null, permission: Permission): boolean {
  if (!user) return false;
  if (user.id === "dev-open-auth") return true;
  return roleHasPermission(user.role, permission);
}

async function headers(extra?: Record<string, string>, forceCsrf = false): Promise<HeadersInit> {
  const csrf = await ensureCsrfToken(forceCsrf);
  return {
    "Content-Type": "application/json",
    ...(csrf ? { "X-CSRF-Token": csrf } : {}),
    ...extra,
  };
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${apiRoot()}${path}`, { credentials: "include" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  return (await res.json()) as T;
}

export async function apiSend<T>(
  method: "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  body?: unknown
): Promise<T> {
  const payload = body === undefined ? undefined : JSON.stringify(body);
  let res = await fetch(`${apiRoot()}${path}`, {
    method,
    credentials: "include",
    headers: await headers(),
    body: payload,
  });
  if (res.status === 403) {
    const first = await res.json().catch(() => ({}));
    const msg = (first as { error?: string }).error ?? "";
    if (/csrf/i.test(msg)) {
      clearCsrfToken();
      res = await fetch(`${apiRoot()}${path}`, {
        method,
        credentials: "include",
        headers: await headers({}, true),
        body: payload,
      });
    } else {
      throw new Error(msg || res.statusText);
    }
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
