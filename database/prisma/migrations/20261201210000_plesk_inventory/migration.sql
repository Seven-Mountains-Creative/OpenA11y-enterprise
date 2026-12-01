-- CreateEnum
CREATE TYPE "PleskAuthMethod" AS ENUM ('API_KEY', 'BASIC');

-- CreateEnum
CREATE TYPE "PleskConnectionStatus" AS ENUM ('UNKNOWN', 'MOCK', 'HEALTHY', 'DEGRADED', 'UNREACHABLE');

-- CreateEnum
CREATE TYPE "PleskHostingStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'DISABLED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "PleskSyncStatus" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "ScanFrequency" AS ENUM ('MANUAL', 'WEEKLY', 'BIWEEKLY', 'MONTHLY');

-- CreateTable
CREATE TABLE "PleskServer" (
    "id" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "hostname" TEXT NOT NULL,
    "apiEndpoint" TEXT NOT NULL,
    "authMethod" "PleskAuthMethod" NOT NULL DEFAULT 'API_KEY',
    "credentialsEnc" TEXT,
    "useMock" BOOLEAN NOT NULL DEFAULT false,
    "tlsVerify" BOOLEAN NOT NULL DEFAULT true,
    "connectionStatus" "PleskConnectionStatus" NOT NULL DEFAULT 'UNKNOWN',
    "lastHealthAt" TIMESTAMP(3),
    "lastHealthMessage" TEXT,
    "apiVersionHint" TEXT,
    "syncSchedule" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "includeDomains" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "excludeDomains" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "defaultMonitoring" JSONB,
    "lastSyncAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PleskServer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PleskSyncRun" (
    "id" TEXT NOT NULL,
    "pleskServerId" TEXT NOT NULL,
    "status" "PleskSyncStatus" NOT NULL DEFAULT 'QUEUED',
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "domainsSeen" INTEGER NOT NULL DEFAULT 0,
    "createdCount" INTEGER NOT NULL DEFAULT 0,
    "updatedCount" INTEGER NOT NULL DEFAULT 0,
    "archivedCount" INTEGER NOT NULL DEFAULT 0,
    "suspendedCount" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "summaryJson" JSONB,
    "bullJobId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PleskSyncRun_pkey" PRIMARY KEY ("id")
);

-- AlterTable Website
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "title" TEXT;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "archived" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "archivedAt" TIMESTAMP(3);
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "archivedReason" TEXT;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "pleskServerId" TEXT;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "pleskExternalId" TEXT;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "domainName" TEXT;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "primaryDomain" TEXT;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "isAlias" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "aliasOf" TEXT;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "subscriptionId" TEXT;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "subscriptionName" TEXT;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "hostingStatus" "PleskHostingStatus" NOT NULL DEFAULT 'UNKNOWN';
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "ownerLogin" TEXT;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "hasWordpress" BOOLEAN;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "marketId" TEXT;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "assignedDeveloperId" TEXT;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "monitoringEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "scanFrequency" "ScanFrequency" NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "lastScanAt" TIMESTAMP(3);
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "nextScanAt" TIMESTAMP(3);
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "lastHealthScore" INTEGER;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "lastCriticalCount" INTEGER;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "lastSeriousCount" INTEGER;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "lastModerateCount" INTEGER;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "lastMinorCount" INTEGER;
ALTER TABLE "Website" ADD COLUMN IF NOT EXISTS "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateIndex
CREATE INDEX "PleskServer_hostname_idx" ON "PleskServer"("hostname");
CREATE INDEX "PleskServer_connectionStatus_idx" ON "PleskServer"("connectionStatus");
CREATE INDEX "PleskSyncRun_pleskServerId_createdAt_idx" ON "PleskSyncRun"("pleskServerId", "createdAt");
CREATE INDEX "PleskSyncRun_status_idx" ON "PleskSyncRun"("status");
CREATE INDEX "Website_domainName_idx" ON "Website"("domainName");
CREATE INDEX "Website_archived_monitoringEnabled_idx" ON "Website"("archived", "monitoringEnabled");
CREATE INDEX "Website_pleskServerId_idx" ON "Website"("pleskServerId");
CREATE INDEX "Website_marketId_idx" ON "Website"("marketId");
CREATE INDEX "Website_assignedDeveloperId_idx" ON "Website"("assignedDeveloperId");

-- Unique for Plesk identity (nullable external id allowed multiple nulls in Postgres)
CREATE UNIQUE INDEX "Website_pleskServerId_pleskExternalId_key" ON "Website"("pleskServerId", "pleskExternalId");

-- AddForeignKey
ALTER TABLE "Website" ADD CONSTRAINT "Website_pleskServerId_fkey" FOREIGN KEY ("pleskServerId") REFERENCES "PleskServer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Website" ADD CONSTRAINT "Website_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Website" ADD CONSTRAINT "Website_assignedDeveloperId_fkey" FOREIGN KEY ("assignedDeveloperId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PleskSyncRun" ADD CONSTRAINT "PleskSyncRun_pleskServerId_fkey" FOREIGN KEY ("pleskServerId") REFERENCES "PleskServer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
