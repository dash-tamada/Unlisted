-- The admin "Campaign" feature — a WhatsApp broadcast to an uploaded/picked
-- contact list, promoting one selected event via a "Book Now" button. See
-- prisma/schema.prisma's WhatsAppBroadcast/WhatsAppBroadcastRecipient doc
-- comments for why these aren't named Campaign/BroadcastCampaign (the
-- existing Campaign model already means "event" everywhere in this
-- codebase).
--
-- IF NOT EXISTS guards throughout, same defensive habit as every other
-- migration in this project.

-- CompanyContact: which organization uploaded/owns this contact — null
-- means it came from the Super Admin's own Master Data import, exactly like
-- every pre-existing row. New Campaign broadcast contact uploads insert
-- into this SAME table tagged with the uploader's org, which is what
-- satisfies "Event Partner uploaded contacts need to update in master data
-- sheet" without a second table to keep in sync.
ALTER TABLE "CompanyContact" ADD COLUMN IF NOT EXISTS "organizationId" TEXT;
CREATE INDEX IF NOT EXISTS "CompanyContact_organizationId_idx" ON "CompanyContact"("organizationId");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'CompanyContact_organizationId_fkey'
    ) THEN
        ALTER TABLE "CompanyContact"
            ADD CONSTRAINT "CompanyContact_organizationId_fkey"
            FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- Organization: per-organizer rate override, same convention as the
-- Utility/Marketing rates already there.
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "whatsappBroadcastRatePaise" INTEGER;

-- SiteSettings: platform default rate. Defaults to 100 paise (₹1.00), not 0
-- — this is the agreed live price ("cost 1 rupe per message sent + 18%
-- GST"), not a to-be-configured-later figure the way the Utility/Marketing
-- rates started at 0.
ALTER TABLE "SiteSettings" ADD COLUMN IF NOT EXISTS "defaultWhatsappBroadcastRatePaise" INTEGER NOT NULL DEFAULT 100;

-- WhatsAppBroadcast: one row per broadcast run.
CREATE TABLE IF NOT EXISTS "WhatsAppBroadcast" (
    "id"                 TEXT NOT NULL,
    "name"               TEXT NOT NULL,
    "organizationId"     TEXT,
    "promotedCampaignId" TEXT NOT NULL,
    "messageText"        TEXT NOT NULL,
    "imageUrl"           TEXT,
    "recipientCount"     INTEGER NOT NULL DEFAULT 0,
    "failedCount"        INTEGER NOT NULL DEFAULT 0,
    "sentByName"         TEXT,
    "costPaise"          INTEGER,
    "status"             TEXT NOT NULL DEFAULT 'SENDING',
    "createdAt"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppBroadcast_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "WhatsAppBroadcast_organizationId_createdAt_idx"
    ON "WhatsAppBroadcast"("organizationId", "createdAt");
CREATE INDEX IF NOT EXISTS "WhatsAppBroadcast_promotedCampaignId_idx"
    ON "WhatsAppBroadcast"("promotedCampaignId");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'WhatsAppBroadcast_organizationId_fkey'
    ) THEN
        ALTER TABLE "WhatsAppBroadcast"
            ADD CONSTRAINT "WhatsAppBroadcast_organizationId_fkey"
            FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'WhatsAppBroadcast_promotedCampaignId_fkey'
    ) THEN
        ALTER TABLE "WhatsAppBroadcast"
            ADD CONSTRAINT "WhatsAppBroadcast_promotedCampaignId_fkey"
            FOREIGN KEY ("promotedCampaignId") REFERENCES "Campaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

-- WhatsAppBroadcastRecipient: one row per number in a broadcast's audience.
CREATE TABLE IF NOT EXISTS "WhatsAppBroadcastRecipient" (
    "id"          TEXT NOT NULL,
    "broadcastId" TEXT NOT NULL,
    "name"        TEXT,
    "mobile"      TEXT NOT NULL,
    "status"      TEXT NOT NULL DEFAULT 'PENDING',
    "error"       TEXT,

    CONSTRAINT "WhatsAppBroadcastRecipient_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "WhatsAppBroadcastRecipient_broadcastId_idx"
    ON "WhatsAppBroadcastRecipient"("broadcastId");
CREATE INDEX IF NOT EXISTS "WhatsAppBroadcastRecipient_mobile_idx"
    ON "WhatsAppBroadcastRecipient"("mobile");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'WhatsAppBroadcastRecipient_broadcastId_fkey'
    ) THEN
        ALTER TABLE "WhatsAppBroadcastRecipient"
            ADD CONSTRAINT "WhatsAppBroadcastRecipient_broadcastId_fkey"
            FOREIGN KEY ("broadcastId") REFERENCES "WhatsAppBroadcast"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
