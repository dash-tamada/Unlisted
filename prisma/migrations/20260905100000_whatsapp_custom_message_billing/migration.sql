-- WhatsApp Custom Message cost tracking (Super Admin -> Settings, and each
-- Event Partner's own detail page). See lib/whatsapp-billing.ts's own
-- comment for the full reasoning: the Custom Message feature sends through
-- one shared Pinnacle/Meta template for every organizer, and Meta can (and
-- did, twice) approve it under a different category than what was actually
-- submitted — so a Super Admin records which category is currently live,
-- and every future send is tagged with that at send time. Rates are
-- per-organizer overrides of a platform default, both in paise.
--
-- IF NOT EXISTS guards throughout, same defensive habit as every other
-- migration in this project.

-- SiteSettings: platform-wide category + default rates.
ALTER TABLE "SiteSettings" ADD COLUMN IF NOT EXISTS "customMessageCategory" TEXT NOT NULL DEFAULT 'MARKETING';
ALTER TABLE "SiteSettings" ADD COLUMN IF NOT EXISTS "defaultWhatsappUtilityRatePaise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SiteSettings" ADD COLUMN IF NOT EXISTS "defaultWhatsappMarketingRatePaise" INTEGER NOT NULL DEFAULT 0;

-- Organization: per-organizer rate override (null = use the platform default).
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "whatsappUtilityRatePaise" INTEGER;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "whatsappMarketingRatePaise" INTEGER;

-- EventCustomMessage: snapshotted at send time, so correcting the platform
-- category/rate later never rewrites what past sends actually cost.
ALTER TABLE "EventCustomMessage" ADD COLUMN IF NOT EXISTS "category" TEXT;
ALTER TABLE "EventCustomMessage" ADD COLUMN IF NOT EXISTS "costPaise" INTEGER;
