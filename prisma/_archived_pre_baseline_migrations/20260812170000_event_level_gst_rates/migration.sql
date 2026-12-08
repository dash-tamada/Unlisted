-- Splits GST config by who owns the decision:
--
--   SiteSettings  the INVOICING ENTITY — GSTIN, legal name, invoice series.
--                 One company, one of each, edited by a Super Admin.
--   Campaign      the EVENT's tax treatment — CGST/SGST rate, inclusive vs
--                 exclusive pricing, SAC code, place of supply. These vary
--                 per event (a concert, a workshop and a food festival can
--                 sit in different slabs, and place of supply is the venue's
--                 state), so they belong to the event.
--   TicketType    an optional override within one event.
--
-- The previous migration put the rate defaults on SiteSettings; this moves
-- them down to Campaign. Existing values are copied onto every campaign
-- BEFORE the columns are dropped, so an event that was already selling keeps
-- charging exactly the rate it was charging.

-- ---------------------------------------------------------------- Campaign
ALTER TABLE "Campaign"
  ADD COLUMN "cgstRateBp"       INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "sgstRateBp"       INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "priceIncludesGst" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "hsnSacCode"       TEXT;

-- Carry the platform defaults down onto every existing event, so nothing
-- silently starts selling untaxed the moment this deploys. Campaigns created
-- after this point start at 0% and the admin sets the rate on the event's GST
-- tab — the UI warns when GST is enabled globally but an event has no rate.
UPDATE "Campaign" SET
  "cgstRateBp"       = COALESCE(s."defaultCgstRateBp", 0),
  "sgstRateBp"       = COALESCE(s."defaultSgstRateBp", 0),
  "priceIncludesGst" = COALESCE(s."defaultPriceIncludesGst", true),
  "hsnSacCode"       = s."defaultHsnSacCode"
FROM "SiteSettings" s
WHERE s."id" = 'singleton';

-- Place of supply was a per-event OVERRIDE of a platform default; it now
-- stands alone. Events that were relying on the default need it written
-- through, or they'd lose their place of supply entirely when the platform
-- one is dropped below.
UPDATE "Campaign" SET
  "placeOfSupplyCode" = s."placeOfSupplyCode",
  "placeOfSupplyName" = s."placeOfSupplyName"
FROM "SiteSettings" s
WHERE s."id" = 'singleton'
  AND "Campaign"."placeOfSupplyCode" IS NULL
  AND s."placeOfSupplyCode" IS NOT NULL;

-- ------------------------------------------------------------ SiteSettings
-- Keeps only the invoicing entity's identity: gstEnabled (master switch),
-- gstin, gstLegalName, invoicePrefix, invoiceSequence.
ALTER TABLE "SiteSettings"
  DROP COLUMN "placeOfSupplyCode",
  DROP COLUMN "placeOfSupplyName",
  DROP COLUMN "defaultCgstRateBp",
  DROP COLUMN "defaultSgstRateBp",
  DROP COLUMN "defaultPriceIncludesGst",
  DROP COLUMN "defaultHsnSacCode";
