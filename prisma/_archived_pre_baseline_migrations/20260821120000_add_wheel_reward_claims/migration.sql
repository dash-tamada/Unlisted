-- Spin Wheel gift collection — adds the RewardClaim table: one row per spin
-- that landed on a slice the organiser marked "collected at the counter"
-- (wheelSegments[].requiresClaim). The participant sees uniqueCode as text
-- and as a QR a few seconds after the wheel settles; a staff member on the
-- Gift Counter tool flips ISSUED -> REDEEMED when they hand the prize over.
--
-- Fully additive — no existing column, table, or default changes. The
-- accompanying wheelSegments shape change (weight -> spinsPerWin,
-- requiresClaim) lives entirely inside the existing Campaign.wheelSegments
-- JSON column, so it needs no DDL: rows written before this migration keep
-- their now-ignored `weight` key and behave as an unweighted random wheel.

-- CreateTable
CREATE TABLE "RewardClaim" (
  "id"                TEXT NOT NULL,
  "campaignId"        TEXT NOT NULL,
  "attemptId"         TEXT NOT NULL,
  "uniqueCode"        TEXT NOT NULL,
  "rewardLabel"       TEXT NOT NULL,
  "status"            TEXT NOT NULL DEFAULT 'ISSUED',
  "redeemedAt"        TIMESTAMP(3),
  "redeemedByStaffId" TEXT,
  "redeemedByName"    TEXT,
  "createdAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RewardClaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RewardClaim_attemptId_key" ON "RewardClaim"("attemptId");
CREATE UNIQUE INDEX "RewardClaim_uniqueCode_key" ON "RewardClaim"("uniqueCode");
CREATE INDEX "RewardClaim_campaignId_idx" ON "RewardClaim"("campaignId");
CREATE INDEX "RewardClaim_campaignId_status_idx" ON "RewardClaim"("campaignId", "status");

-- ------------------------------------------------------------ Foreign keys
ALTER TABLE "RewardClaim"
  ADD CONSTRAINT "RewardClaim_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RewardClaim"
  ADD CONSTRAINT "RewardClaim_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
