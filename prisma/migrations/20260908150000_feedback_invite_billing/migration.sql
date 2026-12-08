-- Feedback invite cost tracking (Feedback Form tab) — extends the same
-- billing convention EventCustomMessage already uses to the "send feedback
-- invites" broadcast, which previously had no per-send record at all
-- (feedback-form/send/route.ts only updated EventFeedbackForm.lastSentAt).
-- Rate: Utility, per lib/whatsapp-billing.ts's shared rate lookup — same
-- SiteSettings.defaultWhatsappUtilityRatePaise / Organization.whatsapp
-- UtilityRatePaise fields the Custom Message feature already reads, so no
-- new rate columns are needed here, only the new send-log table.
--
-- IF NOT EXISTS guards throughout, same defensive habit as every other
-- migration in this project.

CREATE TABLE IF NOT EXISTS "EventFeedbackInviteSend" (
    "id"             TEXT NOT NULL,
    "campaignId"     TEXT NOT NULL,
    "recipientCount" INTEGER NOT NULL,
    "failedCount"    INTEGER NOT NULL DEFAULT 0,
    "sentByName"     TEXT,
    "category"       TEXT,
    "costPaise"      INTEGER,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventFeedbackInviteSend_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "EventFeedbackInviteSend_campaignId_createdAt_idx"
    ON "EventFeedbackInviteSend"("campaignId", "createdAt");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'EventFeedbackInviteSend_campaignId_fkey'
    ) THEN
        ALTER TABLE "EventFeedbackInviteSend"
            ADD CONSTRAINT "EventFeedbackInviteSend_campaignId_fkey"
            FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
