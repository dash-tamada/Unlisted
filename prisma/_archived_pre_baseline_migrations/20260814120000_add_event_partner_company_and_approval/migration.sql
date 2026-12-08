-- Event Partner portal: company profile on Organization, event approval
-- workflow + sales-pause override on Campaign. Every new column is
-- nullable or defaulted, so this is purely additive — no existing row on
-- either table changes meaning, and every campaign that exists today (all
-- organizationId = NULL, i.e. platform-owned) simply gets approvalStatus =
-- 'NOT_SUBMITTED' and salesPaused = false, both of which the application
-- code treats as a no-op for platform-owned campaigns.

-- AlterTable: Organization — company profile + account status
ALTER TABLE "Organization"
  ADD COLUMN "logoUrl" TEXT,
  ADD COLUMN "contactName" TEXT,
  ADD COLUMN "contactMobile" TEXT,
  ADD COLUMN "contactEmail" TEXT,
  ADD COLUMN "businessAddress" TEXT,
  ADD COLUMN "city" TEXT,
  ADD COLUMN "state" TEXT,
  ADD COLUMN "pincode" TEXT,
  ADD COLUMN "website" TEXT,
  ADD COLUMN "gstApplicable" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "gstin" TEXT,
  ADD COLUMN "gstLegalName" TEXT,
  ADD COLUMN "gstRegisteredAddress" TEXT,
  ADD COLUMN "gstState" TEXT,
  ADD COLUMN "gstStateCode" TEXT,
  ADD COLUMN "instagramUrl" TEXT,
  ADD COLUMN "facebookUrl" TEXT,
  ADD COLUMN "youtubeUrl" TEXT,
  ADD COLUMN "supportEmail" TEXT,
  ADD COLUMN "supportMobile" TEXT,
  ADD COLUMN "defaultTermsAndConditions" TEXT,
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "companySetupCompletedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Organization_status_idx" ON "Organization"("status");

-- AlterTable: Campaign — approval workflow + sales-pause override
ALTER TABLE "Campaign"
  ADD COLUMN "approvalStatus" TEXT NOT NULL DEFAULT 'NOT_SUBMITTED',
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "submittedByStaffId" TEXT,
  ADD COLUMN "reviewedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedByName" TEXT,
  ADD COLUMN "approvalRemarks" TEXT,
  ADD COLUMN "salesPaused" BOOLEAN NOT NULL DEFAULT false;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_submittedByStaffId_fkey" FOREIGN KEY ("submittedByStaffId") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "Campaign_approvalStatus_idx" ON "Campaign"("approvalStatus");

-- CreateIndex
CREATE INDEX "Campaign_organizationId_approvalStatus_idx" ON "Campaign"("organizationId", "approvalStatus");
