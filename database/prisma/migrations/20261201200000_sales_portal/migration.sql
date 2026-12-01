-- CreateEnum
CREATE TYPE "OpportunityStatus" AS ENUM ('NEW_PROSPECT', 'SCAN_SCHEDULED', 'SCAN_COMPLETE', 'REPORT_SENT', 'DISCOVERY_CALL', 'PROPOSAL_SENT', 'NEGOTIATION', 'WON', 'LOST', 'FOLLOW_UP');

-- CreateEnum
CREATE TYPE "ScanPreset" AS ENUM ('QUICK', 'STANDARD_SALES', 'COMPREHENSIVE', 'CUSTOM');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "territory" TEXT;

-- CreateTable
CREATE TABLE "Market" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Market_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserMarket" (
    "userId" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    CONSTRAINT "UserMarket_pkey" PRIMARY KEY ("userId","marketId")
);

-- CreateTable
CREATE TABLE "Prospect" (
    "id" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "websiteUrl" TEXT NOT NULL,
    "contactName" TEXT,
    "contactEmail" TEXT,
    "industry" TEXT,
    "territory" TEXT,
    "internalNotes" TEXT,
    "marketId" TEXT,
    "websiteId" TEXT,
    "ownerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Prospect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesOpportunity" (
    "id" TEXT NOT NULL,
    "prospectId" TEXT NOT NULL,
    "status" "OpportunityStatus" NOT NULL DEFAULT 'NEW_PROSPECT',
    "ownerId" TEXT,
    "marketId" TEXT,
    "scanJobId" TEXT,
    "recommendedServices" JSONB,
    "pricingEstimateCents" INTEGER,
    "pricingNote" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SalesOpportunity_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "ScanJob" ADD COLUMN "prospectId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Market_code_key" ON "Market"("code");
CREATE INDEX "UserMarket_marketId_idx" ON "UserMarket"("marketId");
CREATE INDEX "Prospect_ownerId_idx" ON "Prospect"("ownerId");
CREATE INDEX "Prospect_marketId_idx" ON "Prospect"("marketId");
CREATE INDEX "Prospect_websiteUrl_idx" ON "Prospect"("websiteUrl");
CREATE UNIQUE INDEX "SalesOpportunity_scanJobId_key" ON "SalesOpportunity"("scanJobId");
CREATE INDEX "SalesOpportunity_ownerId_status_idx" ON "SalesOpportunity"("ownerId", "status");
CREATE INDEX "SalesOpportunity_prospectId_idx" ON "SalesOpportunity"("prospectId");
CREATE INDEX "SalesOpportunity_marketId_idx" ON "SalesOpportunity"("marketId");
CREATE INDEX "SalesOpportunity_status_idx" ON "SalesOpportunity"("status");
CREATE INDEX "ScanJob_prospectId_idx" ON "ScanJob"("prospectId");

-- AddForeignKey
ALTER TABLE "UserMarket" ADD CONSTRAINT "UserMarket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserMarket" ADD CONSTRAINT "UserMarket_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Prospect" ADD CONSTRAINT "Prospect_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Prospect" ADD CONSTRAINT "Prospect_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Prospect" ADD CONSTRAINT "Prospect_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SalesOpportunity" ADD CONSTRAINT "SalesOpportunity_prospectId_fkey" FOREIGN KEY ("prospectId") REFERENCES "Prospect"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesOpportunity" ADD CONSTRAINT "SalesOpportunity_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SalesOpportunity" ADD CONSTRAINT "SalesOpportunity_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SalesOpportunity" ADD CONSTRAINT "SalesOpportunity_scanJobId_fkey" FOREIGN KEY ("scanJobId") REFERENCES "ScanJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ScanJob" ADD CONSTRAINT "ScanJob_prospectId_fkey" FOREIGN KEY ("prospectId") REFERENCES "Prospect"("id") ON DELETE SET NULL ON UPDATE CASCADE;
