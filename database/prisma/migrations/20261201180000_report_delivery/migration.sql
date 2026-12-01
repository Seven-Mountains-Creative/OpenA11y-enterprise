-- AlterTable
ALTER TABLE "ReportArtifact" ADD COLUMN "executivePdfKey" TEXT;
ALTER TABLE "ReportArtifact" ADD COLUMN "technicalPdfKey" TEXT;
ALTER TABLE "ReportArtifact" ADD COLUMN "emailStatus" TEXT;
ALTER TABLE "ReportArtifact" ADD COLUMN "emailMessageId" TEXT;
ALTER TABLE "ReportArtifact" ADD COLUMN "emailError" TEXT;
ALTER TABLE "ReportArtifact" ADD COLUMN "emailSentAt" TIMESTAMP(3);
ALTER TABLE "ReportArtifact" ADD COLUMN "deliveryAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ReportArtifact" ADD COLUMN "deliveredAt" TIMESTAMP(3);
