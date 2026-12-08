-- Adds self-service/admin ticket cancellation with a Razorpay refund, minus
-- an admin-configurable gateway-fee deduction. Every new column is nullable
-- (or defaulted) and additive — no existing row is touched, no backfill
-- needed, and nothing here can fail against existing data.

-- Platform-wide refund settings (SiteSettings is the existing GST/social
-- links singleton row — see lib/gst-settings.ts).
ALTER TABLE "SiteSettings" ADD COLUMN "refundGatewayFeeBp" INTEGER NOT NULL DEFAULT 0;

-- Cancellation/refund bookkeeping on Order. See the schema.prisma comment
-- on Order.status for the two new status values these support
-- ("CANCEL_PENDING", "CANCELLED") — both are just string values on the
-- existing `status` column, so no column change was needed there.
ALTER TABLE "Order" ADD COLUMN "cancelledAt" TIMESTAMP(3);
ALTER TABLE "Order" ADD COLUMN "cancelReason" TEXT;
ALTER TABLE "Order" ADD COLUMN "cancelledByRole" TEXT;
ALTER TABLE "Order" ADD COLUMN "refundInitiatedPaise" INTEGER;
ALTER TABLE "Order" ADD COLUMN "razorpayRefundId" TEXT;
