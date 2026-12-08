-- On Ground Activities: a category-agnostic "this is an activity" flag, and
-- the Registrations form-builder definition.
--
-- activityEnabled is backfilled from competitionEnabled so every activity
-- already in the list stays in it. It is deliberately a separate column:
-- competitionEnabled remains the Competition-only switch (does the quiz or
-- wheel run), which a Registrations activity has no use for.

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN "activityEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Campaign" ADD COLUMN "activityFormConfig" JSONB;

-- Backfill: anything currently showing as an activity keeps showing.
UPDATE "Campaign" SET "activityEnabled" = true WHERE "competitionEnabled" = true;
