-- Public, unauthenticated "Live Dashboard" link for an event's Registration
-- and Ticket check-in counts (aggregate counts only — never attendee/ticket
-- lists). Off by default for every existing and new campaign; an admin must
-- explicitly enable it and share the generated access code.
ALTER TABLE "Campaign" ADD COLUMN "liveDashboardEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Campaign" ADD COLUMN "liveDashboardAccessCode" TEXT;
