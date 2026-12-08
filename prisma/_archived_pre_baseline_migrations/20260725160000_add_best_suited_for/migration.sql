-- Adds a freeform "Best Suited For" audience label to the event details
-- page's meta card (e.g. "Devotional Music Lovers") — distinct from the
-- existing strict ageGroup bracket (e.g. "All age groups").
ALTER TABLE "Campaign" ADD COLUMN     "bestSuitedFor" TEXT;
