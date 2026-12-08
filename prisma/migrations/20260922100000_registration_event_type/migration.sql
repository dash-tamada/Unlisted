-- Event type (Tickets vs Registration) + registration party-size support.
ALTER TABLE "Campaign" ADD COLUMN IF NOT EXISTS "eventType" TEXT NOT NULL DEFAULT 'TICKETED';
ALTER TABLE "Campaign" ADD COLUMN IF NOT EXISTS "eventMaxAttendeesPerRegistration" INTEGER;
ALTER TABLE "EventRegistration" ADD COLUMN IF NOT EXISTS "attendeeCount" INTEGER NOT NULL DEFAULT 1;
