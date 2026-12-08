-- Moves the GST seller identity from per-campaign to platform-wide.
--
-- Why this is a second migration rather than an edit to
-- 20260812090000_add_gst_and_discount_coupons: that migration may already
-- have been applied. Prisma stores a checksum of every applied migration and
-- refuses to run against a folder whose contents have changed since, so
-- editing an applied migration breaks `migrate deploy` for everyone whose
-- database already has it. Adding a follow-up is safe whether or not the
-- first one has landed.
--
-- Nothing here is destructive to data that matters: the columns being dropped
-- from "Campaign" are days old, carry no orders' worth of history (Order
-- snapshots its own rate and GSTIN at purchase time and is untouched by
-- this), and any values that WERE entered are carried across to
-- "SiteSettings" first.

-- ------------------------------------------------------------ SiteSettings
ALTER TABLE "SiteSettings"
  ADD COLUMN "gstEnabled"              BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "gstin"                   TEXT,
  ADD COLUMN "gstLegalName"            TEXT,
  ADD COLUMN "placeOfSupplyCode"       TEXT,
  ADD COLUMN "placeOfSupplyName"       TEXT,
  ADD COLUMN "defaultCgstRateBp"       INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "defaultSgstRateBp"       INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "defaultPriceIncludesGst" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "defaultHsnSacCode"       TEXT,
  ADD COLUMN "invoicePrefix"           TEXT,
  ADD COLUMN "invoiceSequence"         INTEGER NOT NULL DEFAULT 0;

-- The settings row is created lazily by an upsert in the app, so it may not
-- exist yet. Create it here so the carry-over below has something to write to.
INSERT INTO "SiteSettings" ("id", "updatedAt")
VALUES ('singleton', CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

-- Carry over anything already configured on a campaign. If more than one
-- campaign was configured, the most recently updated one wins — an arbitrary
-- but defensible choice, and in practice there is at most one, since this
-- moved within days of the columns being introduced.
--
-- invoiceSequence takes the MAXIMUM across campaigns, never a sum: the new
-- global series must start above every number already issued, or the next
-- invoice would reuse a number that is already on a customer's invoice.
UPDATE "SiteSettings" SET
  "gstEnabled"              = COALESCE(src."gstEnabled", false),
  "gstin"                   = src."gstin",
  "gstLegalName"            = src."gstLegalName",
  "placeOfSupplyCode"       = src."placeOfSupplyCode",
  "placeOfSupplyName"       = src."placeOfSupplyName",
  "defaultCgstRateBp"       = COALESCE(src."defaultCgstRateBp", 0),
  "defaultSgstRateBp"       = COALESCE(src."defaultSgstRateBp", 0),
  "defaultPriceIncludesGst" = COALESCE(src."defaultPriceIncludesGst", true),
  "defaultHsnSacCode"       = src."defaultHsnSacCode",
  "invoicePrefix"           = src."invoicePrefix"
FROM (
  SELECT "gstEnabled", "gstin", "gstLegalName", "placeOfSupplyCode", "placeOfSupplyName",
         "defaultCgstRateBp", "defaultSgstRateBp", "defaultPriceIncludesGst",
         "defaultHsnSacCode", "invoicePrefix"
  FROM "Campaign"
  WHERE "gstin" IS NOT NULL
  ORDER BY "updatedAt" DESC
  LIMIT 1
) AS src
WHERE "SiteSettings"."id" = 'singleton';

UPDATE "SiteSettings"
SET "invoiceSequence" = GREATEST(
  "invoiceSequence",
  COALESCE((SELECT MAX("invoiceSequence") FROM "Campaign"), 0)
)
WHERE "id" = 'singleton';

-- ---------------------------------------------------------------- Campaign
-- placeOfSupplyCode / placeOfSupplyName are deliberately KEPT — they become
-- the per-event override for an out-of-state venue, with NULL meaning
-- "use the platform default".
ALTER TABLE "Campaign"
  DROP COLUMN "gstEnabled",
  DROP COLUMN "gstin",
  DROP COLUMN "gstLegalName",
  DROP COLUMN "defaultCgstRateBp",
  DROP COLUMN "defaultSgstRateBp",
  DROP COLUMN "defaultPriceIncludesGst",
  DROP COLUMN "defaultHsnSacCode",
  DROP COLUMN "invoicePrefix",
  DROP COLUMN "invoiceSequence";
