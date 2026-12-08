-- Dual-Screen Spin Wheel — adds the WheelDisplaySession table (one row per
-- physical TV/LED/projector screen a customer scans a QR code to join),
-- Campaign.externalScreenEnabled (the Wheel Setup toggle, off by default —
-- never auto-enabled on an existing campaign), and Attempt.displaySessionId
-- (set only for attempts that started from a QR scan; null for every
-- existing attempt and every plain mobile-only attempt going forward).
-- Fully additive — no existing column, table, or default changes.

-- AlterTable: Campaign
ALTER TABLE "Campaign" ADD COLUMN "externalScreenEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "WheelDisplaySession" (
  "id"               TEXT NOT NULL,
  "campaignId"       TEXT NOT NULL,
  "status"           TEXT NOT NULL DEFAULT 'READY',
  "connectedAt"      TIMESTAMP(3),
  "currentAttemptId" TEXT,
  "spinSegmentIndex" INTEGER,
  "spinRewardWon"    TEXT,
  "spinStartedAt"    TIMESTAMP(3),
  "spinDurationMs"   INTEGER,
  "resultShownAt"    TIMESTAMP(3),
  "label"            TEXT,
  "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"        TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WheelDisplaySession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WheelDisplaySession_campaignId_idx" ON "WheelDisplaySession"("campaignId");
CREATE INDEX "WheelDisplaySession_campaignId_status_idx" ON "WheelDisplaySession"("campaignId", "status");

-- ------------------------------------------------------------ Foreign keys
ALTER TABLE "WheelDisplaySession"
  ADD CONSTRAINT "WheelDisplaySession_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable: Attempt
ALTER TABLE "Attempt" ADD COLUMN "displaySessionId" TEXT;

-- CreateIndex
CREATE INDEX "Attempt_displaySessionId_idx" ON "Attempt"("displaySessionId");

-- ------------------------------------------------------------ Foreign keys
ALTER TABLE "Attempt"
  ADD CONSTRAINT "Attempt_displaySessionId_fkey" FOREIGN KEY ("displaySessionId") REFERENCES "WheelDisplaySession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
