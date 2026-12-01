-- AlterEnum ScanFrequency (new values; run once)
ALTER TYPE "ScanFrequency" ADD VALUE 'DAILY';
ALTER TYPE "ScanFrequency" ADD VALUE 'QUARTERLY';
ALTER TYPE "ScanFrequency" ADD VALUE 'CUSTOM';

-- CreateEnum
CREATE TYPE "FindingWorkflowStatus" AS ENUM (
  'OPEN',
  'IN_REVIEW',
  'ASSIGNED',
  'REMEDIATION_IN_PROGRESS',
  'PENDING_VERIFICATION',
  'RESOLVED',
  'ACCEPTED_EXCEPTION',
  'FALSE_POSITIVE'
);

CREATE TYPE "ScheduledJobKind" AS ENUM ('SITE_MONITOR', 'PLESK_SYNC', 'SCHEDULER_TICK');
CREATE TYPE "ScheduledJobStatus" AS ENUM ('QUEUED', 'ACTIVE', 'COMPLETED', 'FAILED', 'SKIPPED');

-- AlterTable Website
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "openFindingCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "lastRegressionCount" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS "Website_nextScanAt_idx" ON "Website"("nextScanAt");

-- CreateTable WebsiteMonitoringConfig
CREATE TABLE "WebsiteMonitoringConfig" (
    "id" TEXT NOT NULL,
    "websiteId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "frequency" "ScanFrequency" NOT NULL DEFAULT 'WEEKLY',
    "maxPages" INTEGER NOT NULL DEFAULT 15,
    "crawlSite" BOOLEAN NOT NULL DEFAULT true,
    "randomizedOffsetMinutes" INTEGER NOT NULL DEFAULT 90,
    "dailyScanBudget" INTEGER NOT NULL DEFAULT 1,
    "customCron" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WebsiteMonitoringConfig_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WebsiteMonitoringConfig_websiteId_key" ON "WebsiteMonitoringConfig"("websiteId");
ALTER TABLE "WebsiteMonitoringConfig" ADD CONSTRAINT "WebsiteMonitoringConfig_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AccessibilityFinding" (
    "id" TEXT NOT NULL,
    "websiteId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "pageUrl" TEXT,
    "wcagCriterion" TEXT,
    "ruleId" TEXT,
    "selector" TEXT,
    "impact" TEXT,
    "summary" TEXT,
    "status" "FindingWorkflowStatus" NOT NULL DEFAULT 'OPEN',
    "assignedToId" TEXT,
    "dueAt" TIMESTAMP(3),
    "documentedReason" TEXT,
    "remediationNotes" TEXT,
    "evidenceRefs" JSONB,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "autoVerifiedAt" TIMESTAMP(3),
    "verificationScanJobId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AccessibilityFinding_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AccessibilityFinding_websiteId_fingerprint_key" ON "AccessibilityFinding"("websiteId", "fingerprint");
CREATE INDEX "AccessibilityFinding_websiteId_status_idx" ON "AccessibilityFinding"("websiteId", "status");
CREATE INDEX "AccessibilityFinding_assignedToId_idx" ON "AccessibilityFinding"("assignedToId");
CREATE INDEX "AccessibilityFinding_dueAt_idx" ON "AccessibilityFinding"("dueAt");

ALTER TABLE "AccessibilityFinding" ADD CONSTRAINT "AccessibilityFinding_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AccessibilityFinding" ADD CONSTRAINT "AccessibilityFinding_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AccessibilityFinding" ADD CONSTRAINT "AccessibilityFinding_verificationScanJobId_fkey" FOREIGN KEY ("verificationScanJobId") REFERENCES "ScanJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "FindingOccurrence" (
    "id" TEXT NOT NULL,
    "findingId" TEXT NOT NULL,
    "scanJobId" TEXT NOT NULL,
    "present" BOOLEAN NOT NULL DEFAULT true,
    "impact" TEXT,
    "pageUrl" TEXT,
    "selector" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FindingOccurrence_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FindingOccurrence_findingId_scanJobId_key" ON "FindingOccurrence"("findingId", "scanJobId");
CREATE INDEX "FindingOccurrence_scanJobId_idx" ON "FindingOccurrence"("scanJobId");
ALTER TABLE "FindingOccurrence" ADD CONSTRAINT "FindingOccurrence_findingId_fkey" FOREIGN KEY ("findingId") REFERENCES "AccessibilityFinding"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FindingOccurrence" ADD CONSTRAINT "FindingOccurrence_scanJobId_fkey" FOREIGN KEY ("scanJobId") REFERENCES "ScanJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "FindingStatusHistory" (
    "id" TEXT NOT NULL,
    "findingId" TEXT NOT NULL,
    "fromStatus" "FindingWorkflowStatus",
    "toStatus" "FindingWorkflowStatus" NOT NULL,
    "reason" TEXT,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FindingStatusHistory_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FindingStatusHistory_findingId_createdAt_idx" ON "FindingStatusHistory"("findingId", "createdAt");
ALTER TABLE "FindingStatusHistory" ADD CONSTRAINT "FindingStatusHistory_findingId_fkey" FOREIGN KEY ("findingId") REFERENCES "AccessibilityFinding"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FindingStatusHistory" ADD CONSTRAINT "FindingStatusHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "FindingComment" (
    "id" TEXT NOT NULL,
    "findingId" TEXT NOT NULL,
    "authorId" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FindingComment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FindingComment_findingId_createdAt_idx" ON "FindingComment"("findingId", "createdAt");
ALTER TABLE "FindingComment" ADD CONSTRAINT "FindingComment_findingId_fkey" FOREIGN KEY ("findingId") REFERENCES "AccessibilityFinding"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FindingComment" ADD CONSTRAINT "FindingComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "ScanComparison" (
    "id" TEXT NOT NULL,
    "websiteId" TEXT,
    "baselineScanJobId" TEXT NOT NULL,
    "currentScanJobId" TEXT NOT NULL,
    "newCount" INTEGER NOT NULL DEFAULT 0,
    "resolvedCount" INTEGER NOT NULL DEFAULT 0,
    "persistentCount" INTEGER NOT NULL DEFAULT 0,
    "severityChangedCount" INTEGER NOT NULL DEFAULT 0,
    "scoreDelta" INTEGER,
    "baselineScore" INTEGER,
    "currentScore" INTEGER,
    "pagesAddedCount" INTEGER NOT NULL DEFAULT 0,
    "pagesRemovedCount" INTEGER NOT NULL DEFAULT 0,
    "methodologyDrift" BOOLEAN NOT NULL DEFAULT false,
    "methodologyNotes" TEXT,
    "summaryJson" JSONB,
    "disclaimer" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ScanComparison_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ScanComparison_currentScanJobId_key" ON "ScanComparison"("currentScanJobId");
CREATE INDEX "ScanComparison_websiteId_createdAt_idx" ON "ScanComparison"("websiteId", "createdAt");
CREATE INDEX "ScanComparison_baselineScanJobId_idx" ON "ScanComparison"("baselineScanJobId");
ALTER TABLE "ScanComparison" ADD CONSTRAINT "ScanComparison_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ScanComparison" ADD CONSTRAINT "ScanComparison_baselineScanJobId_fkey" FOREIGN KEY ("baselineScanJobId") REFERENCES "ScanJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ScanComparison" ADD CONSTRAINT "ScanComparison_currentScanJobId_fkey" FOREIGN KEY ("currentScanJobId") REFERENCES "ScanJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ScheduledJob" (
    "id" TEXT NOT NULL,
    "kind" "ScheduledJobKind" NOT NULL,
    "status" "ScheduledJobStatus" NOT NULL DEFAULT 'QUEUED',
    "websiteId" TEXT,
    "pleskServerId" TEXT,
    "payloadJson" JSONB,
    "errorMessage" TEXT,
    "bullJobId" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ScheduledJob_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ScheduledJob_kind_status_createdAt_idx" ON "ScheduledJob"("kind", "status", "createdAt");
CREATE INDEX "ScheduledJob_websiteId_idx" ON "ScheduledJob"("websiteId");
