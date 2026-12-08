-- Attribute registrations to Tracking Links (mirrors Order.trackingLinkId). Additive.
ALTER TABLE "EventRegistration" ADD COLUMN IF NOT EXISTS "trackingLinkId" TEXT;
CREATE INDEX IF NOT EXISTS "EventRegistration_trackingLinkId_idx" ON "EventRegistration"("trackingLinkId");
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'EventRegistration_trackingLinkId_fkey'
  ) THEN
    ALTER TABLE "EventRegistration"
      ADD CONSTRAINT "EventRegistration_trackingLinkId_fkey"
      FOREIGN KEY ("trackingLinkId") REFERENCES "TrackingLink"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
