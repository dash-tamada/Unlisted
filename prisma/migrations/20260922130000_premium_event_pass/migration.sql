-- Premium Pass: opt-in designed ticket/registration pass configuration.
-- All additive; existing campaigns keep passEnabled=false and render the
-- plain ticket-stub card exactly as before.
ALTER TABLE "Campaign"
  ADD COLUMN IF NOT EXISTS "passEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "passTheme" TEXT,
  ADD COLUMN IF NOT EXISTS "passTagline" TEXT,
  ADD COLUMN IF NOT EXISTS "passValidityLabel" TEXT,
  ADD COLUMN IF NOT EXISTS "passFooterNote" TEXT,
  ADD COLUMN IF NOT EXISTS "passCategoryTags" TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "passAccessItems" TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "passSponsors" JSONB;
