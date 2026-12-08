-- GO-14: index the foreign-key columns that had no supporting index. Postgres
-- does NOT auto-index FK columns, so joins/filters on these were sequential
-- scans (notably Order.eventRegistrationId, which the admin registrations page
-- filters on every load, and Ticket.ticketPhaseId, which grows per ticket
-- sold). Names match Prisma's @@index convention so the schema and DB agree.
CREATE INDEX IF NOT EXISTS "Campaign_submittedByStaffId_idx" ON "Campaign"("submittedByStaffId");
CREATE INDEX IF NOT EXISTS "Coupon_createdByStaffId_idx" ON "Coupon"("createdByStaffId");
CREATE INDEX IF NOT EXISTS "CouponRedemption_customerId_idx" ON "CouponRedemption"("customerId");
CREATE INDEX IF NOT EXISTS "EventRegistration_approvedByStaffId_idx" ON "EventRegistration"("approvedByStaffId");
CREATE INDEX IF NOT EXISTS "EventRegistration_checkedInByStaffId_idx" ON "EventRegistration"("checkedInByStaffId");
CREATE INDEX IF NOT EXISTS "Ticket_ticketPhaseId_idx" ON "Ticket"("ticketPhaseId");
CREATE INDEX IF NOT EXISTS "Ticket_checkedInByStaffId_idx" ON "Ticket"("checkedInByStaffId");
CREATE INDEX IF NOT EXISTS "Ticket_gateId_idx" ON "Ticket"("gateId");
CREATE INDEX IF NOT EXISTS "Order_eventRegistrationId_idx" ON "Order"("eventRegistrationId");
CREATE INDEX IF NOT EXISTS "Order_groupTicketPackageId_idx" ON "Order"("groupTicketPackageId");
CREATE INDEX IF NOT EXISTS "TicketInventoryReservation_groupTicketPackageId_idx" ON "TicketInventoryReservation"("groupTicketPackageId");
CREATE INDEX IF NOT EXISTS "TrackingLink_createdByStaffId_idx" ON "TrackingLink"("createdByStaffId");
CREATE INDEX IF NOT EXISTS "WalkIn_collectedByStaffId_idx" ON "WalkIn"("collectedByStaffId");
