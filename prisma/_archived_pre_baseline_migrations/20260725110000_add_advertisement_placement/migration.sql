-- Advertisement banners can now target one of three storefront slots
-- instead of only the top carousel: TOP (existing behavior, default so
-- existing rows keep showing exactly where they already do), AFTER_LIVE
-- (between Live Events and Upcoming Events), or AFTER_UPCOMING (between
-- Upcoming Events and Past Events).
ALTER TABLE "Advertisement" ADD COLUMN     "placement" TEXT NOT NULL DEFAULT 'TOP';

DROP INDEX "Advertisement_active_order_idx";

CREATE INDEX "Advertisement_placement_active_order_idx" ON "Advertisement"("placement", "active", "order");
