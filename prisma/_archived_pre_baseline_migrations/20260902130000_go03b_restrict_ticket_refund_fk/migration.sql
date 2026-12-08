-- GO-03b (belt-and-braces for GO-03): make the financial-record foreign keys
-- ON DELETE RESTRICT so the database itself refuses to destroy issued tickets
-- or refund records when a campaign is deleted, even if a future code path
-- bypasses the app-layer guard in DELETE /api/campaigns/[id].
--
-- Safe because a campaign only ever has Ticket/Refund rows once it has a paid
-- (or free-but-finalized) order — exactly the case that guard already blocks
-- (409 + soft-delete). A legitimate hard-delete has no tickets/refunds, so
-- RESTRICT never fires on it. Order/EventRegistration stay CASCADE so events
-- with only abandoned (PENDING/FAILED) orders or free registrations remain
-- deletable.
ALTER TABLE "Ticket" DROP CONSTRAINT "Ticket_campaignId_fkey";
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_campaignId_fkey"
  FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Refund" DROP CONSTRAINT "Refund_campaignId_fkey";
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_campaignId_fkey"
  FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
