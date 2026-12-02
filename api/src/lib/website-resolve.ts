import {
  FindingWorkflowStatus,
  prisma,
  type Prisma,
  type Website,
} from "@global-wcag/database";
import {
  canonicalizeDomain,
  domainLookupHosts,
  type CanonicalDomain,
} from "@global-wcag/shared";

export type ResolveWebsiteResult = {
  website: Website;
  created: boolean;
  canonical: CanonicalDomain;
};

function hostFromBaseUrl(baseUrl: string): string | null {
  try {
    return new URL(baseUrl).hostname.toLowerCase().replace(/\.$/, "") || null;
  } catch {
    return null;
  }
}

/** Find an existing Website that matches the canonical domain key (www/apex/path variants). */
export async function findWebsiteByCanonicalDomain(
  domainKey: string,
  tx: Prisma.TransactionClient | typeof prisma = prisma
): Promise<Website | null> {
  const hosts = domainLookupHosts(domainKey);
  if (!hosts.length) return null;

  const byName = await tx.website.findFirst({
    where: {
      archived: false,
      OR: [
        { domainName: { in: hosts, mode: "insensitive" } },
        { primaryDomain: { in: hosts, mode: "insensitive" } },
      ],
    },
    orderBy: [{ monitoringEnabled: "desc" }, { createdAt: "asc" }],
  });
  if (byName) return byName;

  // Legacy scan-created rows often lack domainName — match on baseUrl host variants.
  const candidates = await tx.website.findMany({
    where: {
      archived: false,
      OR: hosts.flatMap((h) => [
        { baseUrl: { startsWith: `https://${h}`, mode: "insensitive" as const } },
        { baseUrl: { startsWith: `http://${h}`, mode: "insensitive" as const } },
        { baseUrl: { startsWith: `https://www.${h.replace(/^www\./, "")}`, mode: "insensitive" as const } },
        { baseUrl: { startsWith: `http://www.${h.replace(/^www\./, "")}`, mode: "insensitive" as const } },
      ]),
    },
    orderBy: [{ monitoringEnabled: "desc" }, { createdAt: "asc" }],
    take: 40,
  });

  for (const row of candidates) {
    const host = hostFromBaseUrl(row.baseUrl);
    if (!host) continue;
    const key = canonicalizeDomain(host)?.domainKey;
    if (key === domainKey) return row;
  }
  return null;
}

/**
 * Attach a scan to an existing Website for this domain, or create one.
 * Sets domainName + canonical https origin. Does not create duplicate domain cards.
 */
export async function findOrCreateWebsiteForUrl(
  url: string,
  opts?: { name?: string | null }
): Promise<ResolveWebsiteResult> {
  const canonical = canonicalizeDomain(url);
  if (!canonical) {
    throw new Error(`Cannot canonicalize domain from URL: ${url}`);
  }

  const existing = await findWebsiteByCanonicalDomain(canonical.domainKey);
  if (existing) {
    const needsPatch =
      existing.domainName !== canonical.domainKey ||
      existing.baseUrl !== canonical.origin ||
      (opts?.name && !existing.name);
    if (needsPatch) {
      const website = await prisma.website.update({
        where: { id: existing.id },
        data: {
          domainName: canonical.domainKey,
          baseUrl: existing.pleskExternalId ? existing.baseUrl : canonical.origin,
          ...(opts?.name && !existing.name ? { name: opts.name } : {}),
        },
      });
      return { website, created: false, canonical };
    }
    return { website: existing, created: false, canonical };
  }

  const website = await prisma.website.create({
    data: {
      baseUrl: canonical.origin,
      domainName: canonical.domainKey,
      name: opts?.name ?? canonical.domainKey,
    },
  });
  return { website, created: true, canonical };
}

function scoreSurvivor(a: Website): number {
  let s = 0;
  if (a.pleskExternalId) s += 1000;
  if (a.monitoringEnabled) s += 100;
  if (a.domainName) s += 10;
  s += Math.min(a.openFindingCount, 99);
  // Prefer older stable id as tie-break via negative timestamp handled by sort
  return s;
}

function pickSurvivor(rows: Website[]): Website {
  return [...rows].sort((a, b) => {
    const d = scoreSurvivor(b) - scoreSurvivor(a);
    if (d !== 0) return d;
    return a.createdAt.getTime() - b.createdAt.getTime();
  })[0]!;
}

async function mergeFindingsIntoSurvivor(
  tx: Prisma.TransactionClient,
  survivorId: string,
  loserId: string
): Promise<void> {
  const loserFindings = await tx.accessibilityFinding.findMany({ where: { websiteId: loserId } });
  for (const f of loserFindings) {
    const existing = await tx.accessibilityFinding.findUnique({
      where: { websiteId_fingerprint: { websiteId: survivorId, fingerprint: f.fingerprint } },
    });
    if (!existing) {
      await tx.accessibilityFinding.update({
        where: { id: f.id },
        data: { websiteId: survivorId },
      });
      continue;
    }
    // Move occurrences that do not already exist on survivor finding
    const occs = await tx.findingOccurrence.findMany({ where: { findingId: f.id } });
    for (const o of occs) {
      const clash = await tx.findingOccurrence.findUnique({
        where: { findingId_scanJobId: { findingId: existing.id, scanJobId: o.scanJobId } },
      });
      if (clash) {
        await tx.findingOccurrence.delete({ where: { id: o.id } });
      } else {
        await tx.findingOccurrence.update({
          where: { id: o.id },
          data: { findingId: existing.id },
        });
      }
    }
    await tx.findingStatusHistory.deleteMany({ where: { findingId: f.id } });
    await tx.findingComment.deleteMany({ where: { findingId: f.id } });
    await tx.accessibilityFinding.delete({ where: { id: f.id } });
  }
}

async function mergeLoserIntoSurvivor(
  tx: Prisma.TransactionClient,
  survivor: Website,
  loser: Website
): Promise<void> {
  if (survivor.id === loser.id) return;

  await tx.scanJob.updateMany({
    where: { websiteId: loser.id },
    data: { websiteId: survivor.id },
  });
  await tx.prospect.updateMany({
    where: { websiteId: loser.id },
    data: { websiteId: survivor.id },
  });
  await tx.scanComparison.updateMany({
    where: { websiteId: loser.id },
    data: { websiteId: survivor.id },
  });
  await tx.scheduledJob.updateMany({
    where: { websiteId: loser.id },
    data: { websiteId: survivor.id },
  });

  await mergeFindingsIntoSurvivor(tx, survivor.id, loser.id);

  const loserMon = await tx.websiteMonitoringConfig.findUnique({ where: { websiteId: loser.id } });
  if (loserMon) {
    const survivorMon = await tx.websiteMonitoringConfig.findUnique({
      where: { websiteId: survivor.id },
    });
    if (!survivorMon) {
      await tx.websiteMonitoringConfig.update({
        where: { id: loserMon.id },
        data: { websiteId: survivor.id },
      });
    } else {
      await tx.websiteMonitoringConfig.delete({ where: { id: loserMon.id } });
    }
  }

  const openCount = await tx.accessibilityFinding.count({
    where: {
      websiteId: survivor.id,
      status: {
        in: [
          FindingWorkflowStatus.OPEN,
          FindingWorkflowStatus.IN_REVIEW,
          FindingWorkflowStatus.ASSIGNED,
          FindingWorkflowStatus.REMEDIATION_IN_PROGRESS,
          FindingWorkflowStatus.PENDING_VERIFICATION,
        ],
      },
    },
  });

  await tx.website.update({
    where: { id: survivor.id },
    data: {
      domainName: canonicalizeDomain(survivor.domainName ?? survivor.baseUrl)?.domainKey ?? survivor.domainName,
      baseUrl:
        survivor.pleskExternalId || loser.pleskExternalId
          ? survivor.baseUrl
          : canonicalizeDomain(survivor.baseUrl)?.origin ?? survivor.baseUrl,
      monitoringEnabled: survivor.monitoringEnabled || loser.monitoringEnabled,
      openFindingCount: openCount,
      lastRegressionCount: Math.max(survivor.lastRegressionCount, loser.lastRegressionCount),
      lastHealthScore: survivor.lastHealthScore ?? loser.lastHealthScore,
      lastScanAt:
        survivor.lastScanAt && loser.lastScanAt
          ? survivor.lastScanAt > loser.lastScanAt
            ? survivor.lastScanAt
            : loser.lastScanAt
          : survivor.lastScanAt ?? loser.lastScanAt,
      nextScanAt: survivor.nextScanAt ?? loser.nextScanAt,
      pleskExternalId: survivor.pleskExternalId ?? loser.pleskExternalId,
      pleskServerId: survivor.pleskServerId ?? loser.pleskServerId,
      name: survivor.name ?? loser.name,
    },
  });

  await tx.website.update({
    where: { id: loser.id },
    data: {
      archived: true,
      archivedAt: new Date(),
      archivedReason: `merged-duplicate-domain→${survivor.id}`,
      monitoringEnabled: false,
      nextScanAt: null,
      openFindingCount: 0,
      domainName: null,
      pleskExternalId: null,
    },
  });
}

export type ConsolidateResult = {
  groupsChecked: number;
  duplicatesMerged: number;
  survivors: string[];
};

/**
 * Merge archived=false Website rows that share a canonical domain key.
 * Safe to call on monitoring portfolio load; no-op when already unique.
 */
export async function consolidateDuplicateWebsites(): Promise<ConsolidateResult> {
  const sites = await prisma.website.findMany({
    where: { archived: false },
    orderBy: { createdAt: "asc" },
  });

  const groups = new Map<string, Website[]>();
  for (const site of sites) {
    const key =
      canonicalizeDomain(site.domainName ?? "")?.domainKey ??
      canonicalizeDomain(site.baseUrl)?.domainKey;
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(site);
    groups.set(key, list);
  }

  let duplicatesMerged = 0;
  const survivors: string[] = [];

  for (const [, rows] of groups) {
    if (rows.length < 2) continue;
    const survivor = pickSurvivor(rows);
    survivors.push(survivor.id);
    await prisma.$transaction(async (tx) => {
      // Re-read inside txn in case concurrent merge
      const fresh = await tx.website.findMany({
        where: { id: { in: rows.map((r) => r.id) }, archived: false },
      });
      if (fresh.length < 2) return;
      const liveSurvivor = fresh.find((r) => r.id === survivor.id) ?? pickSurvivor(fresh);
      for (const loser of fresh) {
        if (loser.id === liveSurvivor.id) continue;
        await mergeLoserIntoSurvivor(tx, liveSurvivor, loser);
        duplicatesMerged += 1;
      }
      // Normalize survivor domainName
      const canon = canonicalizeDomain(liveSurvivor.domainName ?? liveSurvivor.baseUrl);
      if (canon) {
        await tx.website.update({
          where: { id: liveSurvivor.id },
          data: {
            domainName: canon.domainKey,
            ...(liveSurvivor.pleskExternalId ? {} : { baseUrl: canon.origin }),
          },
        });
      }
    });
  }

  return { groupsChecked: groups.size, duplicatesMerged, survivors };
}
