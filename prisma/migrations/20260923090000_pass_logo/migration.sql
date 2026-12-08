-- Premium Pass: event brand logo shown on the pass. Additive.
ALTER TABLE "Campaign" ADD COLUMN IF NOT EXISTS "passLogoUrl" TEXT;
