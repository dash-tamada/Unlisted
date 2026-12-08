-- On Ground Activity category — which kind of activity a row is, so the
-- section can hold more than Quiz/Spin the Wheel over time. Additive only:
-- NOT NULL with a 'COMPETITION' default, which is exactly where every
-- activity that exists today belongs, so no backfill is needed and no
-- existing column, index or default changes.

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN "activityCategory" TEXT NOT NULL DEFAULT 'COMPETITION';
