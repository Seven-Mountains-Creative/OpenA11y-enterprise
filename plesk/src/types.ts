/**
 * Read-only Plesk inventory types.
 * Assumes Plesk Obsidian / REST API style endpoints under `/api/v2` where available.
 * Always verify against the installed Plesk version before production.
 */

export type PleskAuthMethod = "API_KEY" | "BASIC";

export interface PleskCredentials {
  /** Prefer API key (X-API-Key) when the server supports it. */
  apiKey?: string;
  username?: string;
  password?: string;
}

export interface PleskClientConfig {
  /** Absolute API base, e.g. https://plesk.example.com:8443 */
  apiBaseUrl: string;
  authMethod: PleskAuthMethod;
  credentials: PleskCredentials;
  /** When false, TLS verification is disabled — only for broken lab certs; never default in prod. */
  tlsVerify?: boolean;
  /** Explicit mock mode — responses are synthetic and labeled. */
  useMock?: boolean;
  /** Optional include/exclude filters (lowercase hostnames). */
  includeDomains?: string[];
  excludeDomains?: string[];
}

export type HostingStatus = "ACTIVE" | "SUSPENDED" | "DISABLED" | "UNKNOWN";

export interface PleskDomainRecord {
  externalId: string;
  name: string;
  primaryDomain?: string;
  isAlias: boolean;
  aliasOf?: string;
  subscriptionId?: string;
  subscriptionName?: string;
  hostingStatus: HostingStatus;
  ownerLogin?: string;
  /** Only set when Plesk reports WordPress toolkit / similar — never assumed. */
  hasWordpress?: boolean | null;
  raw?: Record<string, unknown>;
}

export interface PleskHealth {
  ok: boolean;
  mode: "live" | "mock";
  message: string;
  apiVersionHint?: string;
}

export interface PleskClient {
  readonly mode: "live" | "mock";
  health(): Promise<PleskHealth>;
  /** Read-only domain inventory. */
  listDomains(): Promise<PleskDomainRecord[]>;
}
