-- Supports the Super Admin Master Data module's Bookings tab
-- (app/api/admin/master-data/bookings/route.ts) — that query spans every
-- event on the platform (never campaign-scoped), so the existing
-- campaignId-prefixed indexes on "Order" don't help it; this is the one
-- that does, for the common "every booking, optionally filtered by
-- status, newest first" query.

-- CreateIndex
CREATE INDEX "Order_status_createdAt_idx" ON "Order"("status", "createdAt");
