import { filterDomains } from "./mock-client.js";
import type {
  HostingStatus,
  PleskClient,
  PleskClientConfig,
  PleskDomainRecord,
  PleskHealth,
} from "./types.js";

/**
 * Read-only Plesk REST client.
 *
 * Version assumptions (must be verified on each install):
 * - Plesk Obsidian / modern REST under `{apiBaseUrl}/api/v2`
 * - Domains: GET `/api/v2/domains` (JSON array or `{ items: [] }` depending on build)
 * - Auth: `X-API-Key` (preferred) or HTTP Basic
 *
 * This client performs GET requests only — no create/update/delete.
 * XML API is not used; enable only behind an explicit future adapter if REST is absent.
 */
export class RestPleskClient implements PleskClient {
  readonly mode = "live" as const;

  constructor(private readonly cfg: PleskClientConfig) {
    if (!cfg.apiBaseUrl?.startsWith("https://") && !cfg.apiBaseUrl?.startsWith("http://")) {
      throw new Error("Plesk apiBaseUrl must be an absolute http(s) URL");
    }
    if (cfg.tlsVerify === false && (process.env.NODE_ENV ?? "development") === "production") {
      console.warn("[plesk] tlsVerify=false in production is strongly discouraged");
    }
  }

  private authHeaders(): Record<string, string> {
    const h: Record<string, string> = { Accept: "application/json" };
    if (this.cfg.authMethod === "API_KEY") {
      const key = this.cfg.credentials.apiKey?.trim();
      if (!key) throw new Error("Plesk API_KEY auth requires credentials.apiKey");
      h["X-API-Key"] = key;
      return h;
    }
    const user = this.cfg.credentials.username?.trim();
    const pass = this.cfg.credentials.password ?? "";
    if (!user) throw new Error("Plesk BASIC auth requires credentials.username");
    h.Authorization = `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`;
    return h;
  }

  private async getJson(path: string): Promise<unknown> {
    const base = this.cfg.apiBaseUrl.replace(/\/$/, "");
    const url = `${base}${path.startsWith("/") ? path : `/${path}`}`;

    // Node fetch uses system TLS; for lab-only insecure mode we rely on NODE_TLS_REJECT_UNAUTHORIZED
    // set by the caller for the sync process duration — never globally in the scan worker for all hosts.
    const res = await fetch(url, {
      method: "GET",
      headers: this.authHeaders(),
      redirect: "manual",
    });
    if (res.status >= 300 && res.status < 400) {
      throw new Error(`Plesk REST unexpected redirect (${res.status}) — check API base URL`);
    }
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`Plesk REST ${res.status}: ${text.slice(0, 240)}`);
    }
    try {
      return text ? JSON.parse(text) : null;
    } catch {
      throw new Error("Plesk REST returned non-JSON body");
    }
  }

  async health(): Promise<PleskHealth> {
    try {
      // Prefer a lightweight endpoint; fall back to domains head/list.
      let hint = "Plesk REST /api/v2 (verify version on server)";
      try {
        const serverInfo = await this.getJson("/api/v2/server");
        if (serverInfo && typeof serverInfo === "object") {
          const v = (serverInfo as Record<string, unknown>).version;
          if (typeof v === "string") hint = `Plesk version field: ${v}`;
        }
      } catch {
        await this.getJson("/api/v2/domains?limit=1");
      }
      return { ok: true, mode: "live", message: "Reachable (read-only probe)", apiVersionHint: hint };
    } catch (e) {
      return {
        ok: false,
        mode: "live",
        message: e instanceof Error ? e.message : String(e),
      };
    }
  }

  async listDomains(): Promise<PleskDomainRecord[]> {
    const raw = await this.getJson("/api/v2/domains");
    const rows = normalizeDomainList(raw);
    const mapped = rows.map(mapDomainRow);
    return filterDomains(mapped, this.cfg.includeDomains, this.cfg.excludeDomains);
  }
}

function normalizeDomainList(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) return raw as Record<string, unknown>[];
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    if (Array.isArray(o.items)) return o.items as Record<string, unknown>[];
    if (Array.isArray(o.data)) return o.data as Record<string, unknown>[];
  }
  return [];
}

function mapDomainRow(row: Record<string, unknown>): PleskDomainRecord {
  const name = String(row.name ?? row.ascii_name ?? row.domain ?? "").toLowerCase();
  const id = String(row.id ?? row.guid ?? name);
  const hosting = String(row.hosting_type ?? row.status ?? "unknown").toLowerCase();
  let hostingStatus: HostingStatus = "UNKNOWN";
  if (hosting.includes("suspend")) hostingStatus = "SUSPENDED";
  else if (hosting.includes("disable") || hosting === "disabled") hostingStatus = "DISABLED";
  else if (hosting.includes("active") || hosting === "ok" || hosting === "enabled") hostingStatus = "ACTIVE";

  const aliases = row.aliases;
  const isAlias = Boolean(row.is_alias ?? row.alias_of);
  const aliasOf =
    typeof row.alias_of === "string"
      ? row.alias_of
      : typeof row.primary_domain === "string" && isAlias
        ? row.primary_domain
        : undefined;

  let hasWordpress: boolean | null = null;
  if (typeof row.has_wordpress === "boolean") hasWordpress = row.has_wordpress;
  else if (typeof row.wordpress === "boolean") hasWordpress = row.wordpress;
  else if (row.wordpress && typeof row.wordpress === "object") hasWordpress = true;

  return {
    externalId: id,
    name,
    primaryDomain: typeof row.base_domain === "string" ? row.base_domain : aliasOf ?? name,
    isAlias,
    aliasOf,
    subscriptionId:
      row.subscription_id != null
        ? String(row.subscription_id)
        : row.webspace_id != null
          ? String(row.webspace_id)
          : undefined,
    subscriptionName:
      typeof row.subscription_name === "string"
        ? row.subscription_name
        : typeof row.webspace_name === "string"
          ? row.webspace_name
          : undefined,
    hostingStatus,
    ownerLogin: typeof row.owner_login === "string" ? row.owner_login : undefined,
    hasWordpress,
    raw: { ...row, _aliasesCount: Array.isArray(aliases) ? aliases.length : undefined },
  };
}
