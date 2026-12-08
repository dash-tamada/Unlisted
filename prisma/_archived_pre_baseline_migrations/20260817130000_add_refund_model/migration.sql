-- Adds the Refund table — one row per refund attempt against an Order,
-- replacing the implicit "refund state" that used to live only as a
-- couple of snapshot columns on Order (refundInitiatedPaise,
-- razorpayRefundId), which can't represent a real INITIATED -> PROCESSING
-- -> REFUNDED/FAILED state machine, a reason taxonomy, gateway error
-- detail, or retry history. Additive only — Order's existing columns are
-- untouched and keep working exactly as before.

-- CreateTable
CREATE TABLE "Refund" (
  "id"                   TEXT NOT NULL,
  "orderId"              TEXT NOT NULL,
  "campaignId"           TEXT NOT NULL,
  "reason"               TEXT NOT NULL,
  "status"               TEXT NOT NULL DEFAULT 'INITIATED',
  "originalAmountPaise"  INTEGER NOT NULL,
  "deductionPaise"       INTEGER NOT NULL,
  "refundAmountPaise"    INTEGER NOT NULL,
  "razorpayPaymentId"    TEXT,
  "razorpayRefundId"     TEXT,
  "requestedByRole"      TEXT NOT NULL,
  "requestedByName"      TEXT,
  "reasonNote"           TEXT,
  "failureReason"        TEXT,
  "failureGatewayError"  JSONB,
  "attemptedAt"          TIMESTAMP(3),
  "requestedAt"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt"          TIMESTAMP(3),
  "createdAt"            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"            TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Refund_orderId_idx" ON "Refund"("orderId");
CREATE INDEX "Refund_campaignId_idx" ON "Refund"("campaignId");
CREATE INDEX "Refund_status_idx" ON "Refund"("status");
CREATE INDEX "Refund_reason_idx" ON "Refund"("reason");

-- ------------------------------------------------------------ Foreign keys
ALTER TABLE "Refund"
  ADD CONSTRAINT "Refund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "Refund_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
