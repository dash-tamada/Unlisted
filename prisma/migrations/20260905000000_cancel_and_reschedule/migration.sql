-- Cancel & Reschedule feature (admin "Cancel & Reschedule" tab).
-- Adds: Campaign.cancelledAt/cancelReason (whole-event cancellation),
-- Order.rescheduleId/rescheduleDecision/rescheduleDecidedAt (per-buyer
-- accept/decline bookkeeping), and the new CampaignReschedule table (one
-- row per reschedule announcement, with the previous/new date+venue
-- snapshot). See prisma/schema.prisma's own comments on each of these for
-- the full reasoning; this file only needs to match that shape exactly.
--
-- IF NOT EXISTS guards throughout so this is a safe no-op to re-run if it's
-- ever pasted into the SQL editor twice by accident (same defensive habit
-- as migrations/20260902120000_add_customer_email).

-- Campaign: whole-event cancellation (lib/refunds.ts#cancelEntireEvent).
ALTER TABLE "Campaign" ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3);
ALTER TABLE "Campaign" ADD COLUMN IF NOT EXISTS "cancelReason" TEXT;

-- CampaignReschedule: one row per reschedule announcement.
CREATE TABLE IF NOT EXISTS "CampaignReschedule" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "previousStartDate" TIMESTAMP(3),
    "previousVenue" TEXT,
    "previousVenueLink" TEXT,
    "newStartDate" TIMESTAMP(3) NOT NULL,
    "newVenue" TEXT,
    "newVenueLink" TEXT,
    "venueChanged" BOOLEAN NOT NULL DEFAULT false,
    "reasonNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notifiedAt" TIMESTAMP(3),

    CONSTRAINT "CampaignReschedule_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "CampaignReschedule_campaignId_idx" ON "CampaignReschedule"("campaignId");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'CampaignReschedule_campaignId_fkey'
    ) THEN
        ALTER TABLE "CampaignReschedule"
            ADD CONSTRAINT "CampaignReschedule_campaignId_fkey"
            FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- Order: per-buyer reschedule response bookkeeping
-- (app/api/public/orders/[id]/reschedule-response/route.ts).
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "rescheduleId" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "rescheduleDecision" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "rescheduleDecidedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Order_rescheduleId_idx" ON "Order"("rescheduleId");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'Order_rescheduleId_fkey'
    ) THEN
        ALTER TABLE "Order"
            ADD CONSTRAINT "Order_rescheduleId_fkey"
            FOREIGN KEY ("rescheduleId") REFERENCES "CampaignReschedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
