-- Event details page (BookMyShow-style) fields on Campaign: a wide 16:9
-- hero image separate from the existing tall eventBannerUrl poster, plus
-- freeform duration/age-group/language/genre, multi-value tags, and a
-- Free/Paid price label with an admin-controlled "Filling Fast" badge.
-- None of this is tied to real payment processing — Book Now still runs
-- the existing free registration flow regardless of isPaid/priceAmount.
ALTER TABLE "Campaign" ADD COLUMN     "eventDetailBannerUrl" TEXT,
ADD COLUMN     "durationLabel" TEXT,
ADD COLUMN     "ageGroup" TEXT,
ADD COLUMN     "language" TEXT,
ADD COLUMN     "genre" TEXT,
ADD COLUMN     "tags" JSONB,
ADD COLUMN     "isPaid" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "priceAmount" INTEGER,
ADD COLUMN     "fillingFast" BOOLEAN NOT NULL DEFAULT false;

-- Anonymous per-device "I'm Interested" taps on the event details page.
CREATE TABLE "EventInterest" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventInterest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EventInterest_campaignId_idx" ON "EventInterest"("campaignId");

CREATE UNIQUE INDEX "EventInterest_campaignId_deviceId_key" ON "EventInterest"("campaignId", "deviceId");

ALTER TABLE "EventInterest" ADD CONSTRAINT "EventInterest_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
