import {
  FindingWorkflowStatus,
  prisma,
  type Prisma,
} from "@global-wcag/database";
import {
  compareScanReports,
  frequencyIntervalMinutes,
  issueFingerprint,
  nextRunWithOffset,
  scopeMetaFromConfig,
  type ScanFrequencyId,
  type ScanReport,
} from "@global-wcag/shared";

const AUTO_VERIFY_FROM: FindingWorkflowStatus[] = [
  FindingWorkflowStatus.PENDING_VERIFICATION,
  FindingWorkflowStatus.REMEDIATION_IN_PROGRESS,
  FindingWorkflowStatus.RESOLVED,
];

/**
 * After a scan completes: upsert findings, persist comparison vs prior baseline,
 * auto-verify eligible findings when fingerprints disappear.
 * Never modifies client websites.
 */
export async function syncFindingsAfterScan(opts: {
  scanJobId: string;
  websiteId: string | null;
  report: ScanReport;
  scoreVersion: number;
}): Promise<void> {
  const { scanJobId, websiteId, report, scoreVersion } = opts;
  if (!websiteId) return;

  const currentJob = await prisma.scanJob.findUnique({ where: { id: scanJobId } });
  if (!currentJob) return;
  const currentConfig = (currentJob.configJson ?? {}) as Record<string, unknown>;

  const fingerprintsPresent = new Set<string>();
  for (const issue of report.issues) {
    const fp = issueFingerprint(issue);
    fingerprintsPresent.add(fp);
    const summary = `${issue.wcagCriterion} · ${issue.axeRuleId ?? issue.customRuleId ?? issue.source}`;
    const existing = await prisma.accessibilityFinding.findUnique({
      where: { websiteId_fingerprint: { websiteId, fingerprint: fp } },
    });

    if (!existing) {
      const created = await prisma.accessibilityFinding.create({
        data: {
          websiteId,
          fingerprint: fp,
          pageUrl: issue.pageUrl,
          wcagCriterion: issue.wcagCriterion,
          ruleId: issue.axeRuleId ?? issue.customRuleId ?? issue.source,
          selector: issue.selector ?? null,
          impact: issue.impact,
          summary,
          status: FindingWorkflowStatus.OPEN,
          lastSeenAt: new Date(),
        },
      });
      await prisma.findingStatusHistory.create({
        data: {
          findingId: created.id,
          fromStatus: null,
          toStatus: FindingWorkflowStatus.OPEN,
          reason: "Detected on scan",
        },
      });
      await prisma.findingOccurrence.create({
        data: {
          findingId: created.id,
          scanJobId,
          present: true,
          impact: issue.impact,
          pageUrl: issue.pageUrl,
          selector: issue.selector ?? null,
        },
      });
    } else {
      await prisma.accessibilityFinding.update({
        where: { id: existing.id },
        data: {
          lastSeenAt: new Date(),
          impact: issue.impact,
          pageUrl: issue.pageUrl,
          selector: issue.selector ?? null,
          summary,
          // Re-open if previously resolved but reappeared (unless exception/FP)
          ...(existing.status === FindingWorkflowStatus.RESOLVED
            ? {
                status: FindingWorkflowStatus.OPEN,
                resolvedAt: null,
                autoVerifiedAt: null,
              }
            : {}),
        },
      });
      if (existing.status === FindingWorkflowStatus.RESOLVED) {
        await prisma.findingStatusHistory.create({
          data: {
            findingId: existing.id,
            fromStatus: FindingWorkflowStatus.RESOLVED,
            toStatus: FindingWorkflowStatus.OPEN,
            reason: "Reappeared on subsequent scan",
          },
        });
      }
      await prisma.findingOccurrence.upsert({
        where: { findingId_scanJobId: { findingId: existing.id, scanJobId } },
        create: {
          findingId: existing.id,
          scanJobId,
          present: true,
          impact: issue.impact,
          pageUrl: issue.pageUrl,
          selector: issue.selector ?? null,
        },
        update: {
          present: true,
          impact: issue.impact,
          pageUrl: issue.pageUrl,
          selector: issue.selector ?? null,
        },
      });
    }
  }

  // Auto-verify / mark absent for tracked findings not in this scan
  const tracked = await prisma.accessibilityFinding.findMany({
    where: {
      websiteId,
      status: { in: AUTO_VERIFY_FROM },
    },
  });
  for (const finding of tracked) {
    if (fingerprintsPresent.has(finding.fingerprint)) continue;
    await prisma.findingOccurrence.upsert({
      where: { findingId_scanJobId: { findingId: finding.id, scanJobId } },
      create: {
        findingId: finding.id,
        scanJobId,
        present: false,
        impact: finding.impact,
        pageUrl: finding.pageUrl,
        selector: finding.selector,
      },
      update: { present: false },
    });
    if (
      finding.status === FindingWorkflowStatus.PENDING_VERIFICATION ||
      finding.status === FindingWorkflowStatus.REMEDIATION_IN_PROGRESS
    ) {
      await prisma.accessibilityFinding.update({
        where: { id: finding.id },
        data: {
          status: FindingWorkflowStatus.RESOLVED,
          resolvedAt: new Date(),
          autoVerifiedAt: new Date(),
          verificationScanJobId: scanJobId,
        },
      });
      await prisma.findingStatusHistory.create({
        data: {
          findingId: finding.id,
          fromStatus: finding.status,
          toStatus: FindingWorkflowStatus.RESOLVED,
          reason: "Auto-verified: fingerprint absent on subsequent scan",
        },
      });
    }
  }

  // Comparison vs most recent prior completed scan for same website
  const baseline = await prisma.scanJob.findFirst({
    where: {
      websiteId,
      status: "COMPLETED",
      id: { not: scanJobId },
      report: { isNot: null },
    },
    orderBy: { completedAt: "desc" },
    include: { report: true },
  });

  let regressionNew = 0;
  if (baseline?.report?.reportJson) {
    const baselineReport = baseline.report.reportJson as unknown as ScanReport;
    const result = compareScanReports(baselineReport, report, {
      baseline: scopeMetaFromConfig(
        baseline.configJson as Record<string, unknown>,
        baseline.report.scoreVersion
      ),
      current: scopeMetaFromConfig(currentConfig, scoreVersion),
    });
    regressionNew = result.methodologyDrift.flagged ? 0 : result.newFindings.length;

    await prisma.scanComparison.upsert({
      where: { currentScanJobId: scanJobId },
      create: {
        websiteId,
        baselineScanJobId: baseline.id,
        currentScanJobId: scanJobId,
        newCount: result.newFindings.length,
        resolvedCount: result.resolvedFindings.length,
        persistentCount: result.persistentFindings.length,
        severityChangedCount: result.severityChanges.length,
        scoreDelta: result.scoreDelta,
        baselineScore: result.baselineScore,
        currentScore: result.currentScore,
        pagesAddedCount: result.pagesAdded.length,
        pagesRemovedCount: result.pagesRemoved.length,
        methodologyDrift: result.methodologyDrift.flagged,
        methodologyNotes: result.methodologyDrift.reasons.join("; ") || null,
        summaryJson: result as unknown as Prisma.InputJsonValue,
        disclaimer: result.disclaimer,
      },
      update: {
        newCount: result.newFindings.length,
        resolvedCount: result.resolvedFindings.length,
        persistentCount: result.persistentFindings.length,
        severityChangedCount: result.severityChanges.length,
        scoreDelta: result.scoreDelta,
        baselineScore: result.baselineScore,
        currentScore: result.currentScore,
        pagesAddedCount: result.pagesAdded.length,
        pagesRemovedCount: result.pagesRemoved.length,
        methodologyDrift: result.methodologyDrift.flagged,
        methodologyNotes: result.methodologyDrift.reasons.join("; ") || null,
        summaryJson: result as unknown as Prisma.InputJsonValue,
        disclaimer: result.disclaimer,
      },
    });
  }

  const openCount = await prisma.accessibilityFinding.count({
    where: {
      websiteId,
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

  const site = await prisma.website.findUnique({
    where: { id: websiteId },
    include: { monitoringConfig: true },
  });
  let nextScanAt: Date | null | undefined = undefined;
  if (site?.monitoringEnabled) {
    const freq = (site.monitoringConfig?.frequency ?? site.scanFrequency) as ScanFrequencyId;
    const interval = frequencyIntervalMinutes(freq);
    const offsetMax = site.monitoringConfig?.randomizedOffsetMinutes ?? 90;
    if (interval) {
      nextScanAt = nextRunWithOffset(new Date(), interval, offsetMax);
    }
  }

  await prisma.website.update({
    where: { id: websiteId },
    data: {
      openFindingCount: openCount,
      lastRegressionCount: regressionNew,
      ...(nextScanAt ? { nextScanAt } : {}),
    },
  });
}
