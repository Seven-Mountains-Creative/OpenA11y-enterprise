import {
  PleskConnectionStatus,
  PleskHostingStatus,
  PleskSyncStatus,
  prisma,
  ScanFrequency,
  type Prisma,
} from "@global-wcag/database";
import { canonicalizeDomain } from "@global-wcag/shared";
import { createPleskClient } from "./factory.js";
import { decryptSecret, requireEncryptionKey } from "./crypto.js";
import type { HostingStatus, PleskCredentials, PleskDomainRecord } from "./types.js";

export interface SyncResult {
  syncRunId: string;
  domainsSeen: number;
  createdCount: number;
  updatedCount: number;
  archivedCount: number;
  suspendedCount: number;
}

function mapHosting(status: HostingStatus): PleskHostingStatus {
  switch (status) {
    case "ACTIVE":
      return PleskHostingStatus.ACTIVE;
    case "SUSPENDED":
      return PleskHostingStatus.SUSPENDED;
    case "DISABLED":
      return PleskHostingStatus.DISABLED;
    default:
      return PleskHostingStatus.UNKNOWN;
  }
}

function toBaseUrl(domain: string): string {
  return canonicalizeDomain(domain)?.origin ?? `https://${domain.replace(/^https?:\/\//i, "").replace(/\/$/, "")}`;
}

function toDomainKey(domain: string): string {
  return canonicalizeDomain(domain)?.domainKey ?? domain.toLowerCase().replace(/^www\./, "");
}

function consolidateAliases(domains: PleskDomainRecord[]): PleskDomainRecord[] {
  // Prefer primary (non-alias) rows; keep aliases as separate inventory rows for visibility.
  const byName = new Map<string, PleskDomainRecord>();
  for (const d of domains) {
    const key = d.name.toLowerCase();
    const prev = byName.get(key);
    if (!prev || (prev.isAlias && !d.isAlias)) {
      byName.set(key, d);
    }
  }
  return [...byName.values()];
}

/**
 * Run a read-only inventory sync for one Plesk server.
 * Job payloads must carry only `{ pleskServerId, syncRunId }` — never credentials.
 * Historical ScanJob / ReportArtifact rows are preserved; removed domains are archived.
 */
export async function runPleskServerSync(opts: {
  pleskServerId: string;
  syncRunId: string;
}): Promise<SyncResult> {
  const server = await prisma.pleskServer.findUnique({ where: { id: opts.pleskServerId } });
  if (!server) {
    throw new Error(`PleskServer ${opts.pleskServerId} not found`);
  }

  await prisma.pleskSyncRun.update({
    where: { id: opts.syncRunId },
    data: { status: PleskSyncStatus.RUNNING, startedAt: new Date(), errorMessage: null },
  });

  let credentials: PleskCredentials = {};
  if (server.credentialsEnc) {
    try {
      credentials = JSON.parse(decryptSecret(server.credentialsEnc, requireEncryptionKey())) as PleskCredentials;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await failRun(opts.syncRunId, server.id, `Credential decrypt failed: ${message}`);
      throw e;
    }
  }

  const prevTls = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  if (server.tlsVerify === false) {
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  }

  try {
    const client = createPleskClient({
      apiBaseUrl: server.apiEndpoint,
      authMethod: server.authMethod === "BASIC" ? "BASIC" : "API_KEY",
      credentials,
      tlsVerify: server.tlsVerify,
      useMock: server.useMock,
      includeDomains: server.includeDomains,
      excludeDomains: server.excludeDomains,
    });

    const health = await client.health();
    const connectionStatus = server.useMock
      ? PleskConnectionStatus.MOCK
      : health.ok
        ? PleskConnectionStatus.HEALTHY
        : PleskConnectionStatus.UNREACHABLE;

    await prisma.pleskServer.update({
      where: { id: server.id },
      data: {
        connectionStatus,
        lastHealthAt: new Date(),
        lastHealthMessage: health.message,
        apiVersionHint: health.apiVersionHint ?? null,
      },
    });

    if (!health.ok && !server.useMock) {
      await failRun(opts.syncRunId, server.id, health.message);
      throw new Error(health.message);
    }

    const rawDomains = await client.listDomains();
    const domains = consolidateAliases(rawDomains);
    const seenExternalIds = new Set<string>();

    let createdCount = 0;
    let updatedCount = 0;
    let suspendedCount = 0;

    const defaultMon = (server.defaultMonitoring ?? {}) as {
      monitoringEnabled?: boolean;
      scanFrequency?: ScanFrequency;
    };

    for (const d of domains) {
      seenExternalIds.add(d.externalId);
      if (d.hostingStatus === "SUSPENDED") suspendedCount += 1;

      const domainKey = toDomainKey(d.name);
      const primaryKey = toDomainKey(d.primaryDomain ?? d.name);

      const existing = await prisma.website.findFirst({
        where: {
          pleskServerId: server.id,
          OR: [
            { pleskExternalId: d.externalId },
            { domainName: domainKey },
            { domainName: d.name.toLowerCase() },
          ],
        },
      });

      const data: Prisma.WebsiteUpdateInput = {
        name: d.name,
        title: existing?.title ?? d.name,
        baseUrl: toBaseUrl(d.primaryDomain ?? d.name),
        domainName: domainKey,
        primaryDomain: primaryKey,
        isAlias: d.isAlias,
        aliasOf: d.aliasOf?.toLowerCase() ?? null,
        subscriptionId: d.subscriptionId ?? null,
        subscriptionName: d.subscriptionName ?? null,
        hostingStatus: mapHosting(d.hostingStatus),
        ownerLogin: d.ownerLogin ?? null,
        hasWordpress: d.hasWordpress ?? null,
        archived: false,
        archivedAt: null,
        archivedReason: null,
        pleskServer: { connect: { id: server.id } },
        pleskExternalId: d.externalId,
      };

      if (existing) {
        await prisma.website.update({ where: { id: existing.id }, data });
        updatedCount += 1;
      } else {
        await prisma.website.create({
          data: {
            name: d.name,
            title: d.name,
            baseUrl: toBaseUrl(d.primaryDomain ?? d.name),
            domainName: domainKey,
            primaryDomain: primaryKey,
            isAlias: d.isAlias,
            aliasOf: d.aliasOf ? toDomainKey(d.aliasOf) : null,
            subscriptionId: d.subscriptionId ?? null,
            subscriptionName: d.subscriptionName ?? null,
            hostingStatus: mapHosting(d.hostingStatus),
            ownerLogin: d.ownerLogin ?? null,
            hasWordpress: d.hasWordpress ?? null,
            pleskServerId: server.id,
            pleskExternalId: d.externalId,
            monitoringEnabled: Boolean(defaultMon.monitoringEnabled),
            scanFrequency: defaultMon.scanFrequency ?? ScanFrequency.MANUAL,
          },
        });
        createdCount += 1;
      }
    }

    // Sites previously synced from this server but missing now → archive (keep reports).
    const stale = await prisma.website.findMany({
      where: {
        pleskServerId: server.id,
        archived: false,
        pleskExternalId: { not: null },
      },
      select: { id: true, pleskExternalId: true },
    });
    let archivedCount = 0;
    for (const row of stale) {
      if (row.pleskExternalId && !seenExternalIds.has(row.pleskExternalId)) {
        await prisma.website.update({
          where: { id: row.id },
          data: {
            archived: true,
            archivedAt: new Date(),
            archivedReason: "Removed from Plesk inventory during sync",
            monitoringEnabled: false,
          },
        });
        archivedCount += 1;
      }
    }

    const result: SyncResult = {
      syncRunId: opts.syncRunId,
      domainsSeen: domains.length,
      createdCount,
      updatedCount,
      archivedCount,
      suspendedCount,
    };

    await prisma.pleskSyncRun.update({
      where: { id: opts.syncRunId },
      data: {
        status: PleskSyncStatus.COMPLETED,
        finishedAt: new Date(),
        domainsSeen: result.domainsSeen,
        createdCount,
        updatedCount,
        archivedCount,
        suspendedCount,
        summaryJson: result as unknown as Prisma.InputJsonValue,
      },
    });
    await prisma.pleskServer.update({
      where: { id: server.id },
      data: { lastSyncAt: new Date() },
    });

    return result;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await failRun(opts.syncRunId, server.id, message).catch(() => {});
    throw e;
  } finally {
    if (server.tlsVerify === false) {
      if (prevTls === undefined) delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
      else process.env.NODE_TLS_REJECT_UNAUTHORIZED = prevTls;
    }
  }
}

async function failRun(syncRunId: string, serverId: string, message: string): Promise<void> {
  await prisma.pleskSyncRun.update({
    where: { id: syncRunId },
    data: {
      status: PleskSyncStatus.FAILED,
      finishedAt: new Date(),
      errorMessage: message,
    },
  });
  await prisma.pleskServer.update({
    where: { id: serverId },
    data: {
      connectionStatus: PleskConnectionStatus.UNREACHABLE,
      lastHealthAt: new Date(),
      lastHealthMessage: message,
    },
  });
}
