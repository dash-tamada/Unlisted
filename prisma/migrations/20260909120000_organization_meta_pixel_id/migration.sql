-- Event Partner Analytics: lets a partner attach their OWN Meta Pixel ID
-- (Settings -> Analytics & Tracking) so their campaign pages report into
-- their own Meta Ads/Events Manager account, separate from the platform's
-- own NEXT_PUBLIC_META_PIXEL_ID. See Organization.metaPixelId's doc comment
-- in prisma/schema.prisma and components/public/PartnerPixelTracker.tsx.
--
-- IF NOT EXISTS guard, same defensive habit as every other migration in
-- this project.
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "metaPixelId" TEXT;
