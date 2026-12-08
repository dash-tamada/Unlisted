-- Dedicated homepage Spotlight image, separate from eventBannerUrl (which
-- stays the "Events Image" used on event cards). Falls back to
-- eventBannerUrl in application code when unset.
ALTER TABLE "Campaign" ADD COLUMN "spotlightImageUrl" TEXT;
