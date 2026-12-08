-- Competition becomes an optional add-on rather than a mandatory part of
-- every campaign: type is now nullable (null until an admin turns
-- Competition on and picks Quiz/Spin Wheel for the first time), and
-- competitionEnabled tracks whether it's currently switched on.
ALTER TABLE "Campaign" ALTER COLUMN "type" DROP DEFAULT,
ALTER COLUMN "type" DROP NOT NULL;

ALTER TABLE "Campaign" ADD COLUMN     "competitionEnabled" BOOLEAN NOT NULL DEFAULT false;

-- Existing campaigns already have a real type value (QUIZ/SPIN_WHEEL) and
-- have been running that experience all along, so mark Competition as
-- already-on for them rather than silently hiding what they've already
-- built when this ships.
UPDATE "Campaign" SET "competitionEnabled" = true WHERE "type" IS NOT NULL;

-- Admin-customizable fields for the Walk-in desk form, mirroring
-- eventCustomFields on Event Registration.
ALTER TABLE "Campaign" ADD COLUMN     "walkInCustomFields" JSONB;

ALTER TABLE "WalkIn" ADD COLUMN     "customFields" JSONB;
