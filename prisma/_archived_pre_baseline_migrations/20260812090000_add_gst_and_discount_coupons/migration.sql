-- GST configuration + discount coupons for native ticketing.
--
-- Every column added here is nullable or has a default, and every new table
-- is additive, so this migration is safe to apply to a live database with
-- existing orders: nothing is rewritten, no existing row changes meaning,
-- and campaigns that never turn GST on keep behaving exactly as before
-- (gstEnabled defaults to false, and the tax path is skipped entirely).
--
-- Rates are basis points (1% = 100bp) and amounts are paise — see the
-- comments in schema.prisma for why integers rather than floats/rupees.

-- ---------------------------------------------------------------- Campaign
ALTER TABLE "Campaign"
  ADD COLUMN "gstEnabled"              BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "gstin"                   TEXT,
  ADD COLUMN "gstLegalName"            TEXT,
  ADD COLUMN "placeOfSupplyCode"       TEXT,
  ADD COLUMN "placeOfSupplyName"       TEXT,
  ADD COLUMN "defaultCgstRateBp"       INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "defaultSgstRateBp"       INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "defaultPriceIncludesGst" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "defaultHsnSacCode"       TEXT,
  ADD COLUMN "invoicePrefix"           TEXT,
  ADD COLUMN "invoiceSequence"         INTEGER NOT NULL DEFAULT 0;

-- -------------------------------------------------------------- TicketType
ALTER TABLE "TicketType"
  ADD COLUMN "gstEnabled"       BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "cgstRateBp"       INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "sgstRateBp"       INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "priceIncludesGst" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "hsnSacCode"       TEXT;

-- ------------------------------------------------------------------- Order
ALTER TABLE "Order"
  ADD COLUMN "grossListedPaise"  INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "discountPaise"     INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "taxableValuePaise" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "cgstRateBp"        INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "sgstRateBp"        INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "cgstAmountPaise"   INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "sgstAmountPaise"   INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "totalPaise"        INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "gstApplied"        BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "priceIncludedGst"  BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "hsnSacCode"        TEXT,
  ADD COLUMN "placeOfSupplyCode" TEXT,
  ADD COLUMN "placeOfSupplyName" TEXT,
  ADD COLUMN "sellerGstin"       TEXT,
  ADD COLUMN "invoiceNumber"     TEXT,
  ADD COLUMN "invoiceSeq"        INTEGER,
  ADD COLUMN "invoicedAt"        TIMESTAMP(3),
  ADD COLUMN "couponId"          TEXT,
  ADD COLUMN "couponCode"        TEXT;

-- Backfill the paise columns for orders that predate this migration, so
-- historical revenue reads identically whether a report uses the legacy
-- rupee columns or the new paise ones. These orders carried no tax and no
-- discount, so taxable value is simply the whole amount — which keeps the
-- invariant (taxable + cgst + sgst = total) true for every row in the
-- table, not just new ones.
UPDATE "Order" SET
  "grossListedPaise"  = "totalAmount" * 100,
  "taxableValuePaise" = "totalAmount" * 100,
  "totalPaise"        = "totalAmount" * 100;

CREATE UNIQUE INDEX "Order_invoiceNumber_key" ON "Order"("invoiceNumber");
CREATE INDEX "Order_couponId_idx" ON "Order"("couponId");
CREATE INDEX "Order_campaignId_status_paidAt_idx" ON "Order"("campaignId", "status", "paidAt");

-- ------------------------------------------------------------------ Coupon
CREATE TABLE "Coupon" (
  "id"                   TEXT NOT NULL,
  "campaignId"           TEXT NOT NULL,
  "code"                 TEXT NOT NULL,
  "description"          TEXT,
  "discountType"         TEXT NOT NULL,
  "percentBp"            INTEGER,
  "flatPaise"            INTEGER,
  "maxDiscountPaise"     INTEGER,
  "minOrderPaise"        INTEGER NOT NULL DEFAULT 0,
  "totalRedemptionLimit" INTEGER,
  "perCustomerLimit"     INTEGER,
  "startsAt"             TIMESTAMP(3),
  "endsAt"               TIMESTAMP(3),
  "active"               BOOLEAN NOT NULL DEFAULT true,
  "redeemedCount"        INTEGER NOT NULL DEFAULT 0,
  "createdByStaffId"     TEXT,
  "createdAt"            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"            TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Coupon_campaignId_code_key" ON "Coupon"("campaignId", "code");
CREATE INDEX "Coupon_campaignId_active_idx" ON "Coupon"("campaignId", "active");

CREATE TABLE "CouponTicketType" (
  "id"           TEXT NOT NULL,
  "couponId"     TEXT NOT NULL,
  "ticketTypeId" TEXT NOT NULL,
  CONSTRAINT "CouponTicketType_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CouponTicketType_couponId_ticketTypeId_key" ON "CouponTicketType"("couponId", "ticketTypeId");
CREATE INDEX "CouponTicketType_ticketTypeId_idx" ON "CouponTicketType"("ticketTypeId");

CREATE TABLE "CouponTicketPhase" (
  "id"            TEXT NOT NULL,
  "couponId"      TEXT NOT NULL,
  "ticketPhaseId" TEXT NOT NULL,
  CONSTRAINT "CouponTicketPhase_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CouponTicketPhase_couponId_ticketPhaseId_key" ON "CouponTicketPhase"("couponId", "ticketPhaseId");
CREATE INDEX "CouponTicketPhase_ticketPhaseId_idx" ON "CouponTicketPhase"("ticketPhaseId");

CREATE TABLE "CouponRedemption" (
  "id"              TEXT NOT NULL,
  "couponId"        TEXT NOT NULL,
  "campaignId"      TEXT NOT NULL,
  "orderId"         TEXT NOT NULL,
  "couponCode"      TEXT NOT NULL,
  "customerId"      TEXT,
  "buyerName"       TEXT NOT NULL,
  "buyerMobile"     TEXT NOT NULL,
  "buyerEmail"      TEXT,
  "discountPaise"   INTEGER NOT NULL,
  "orderGrossPaise" INTEGER NOT NULL,
  "orderTotalPaise" INTEGER NOT NULL,
  "status"          TEXT NOT NULL DEFAULT 'RESERVED',
  "reservedAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "redeemedAt"      TIMESTAMP(3),
  "releasedAt"      TIMESTAMP(3),
  "releaseReason"   TEXT,
  CONSTRAINT "CouponRedemption_pkey" PRIMARY KEY ("id")
);
-- One redemption per order: this is the constraint that makes a
-- double-submitted checkout structurally incapable of claiming the same
-- coupon twice, rather than relying on application-level checks alone.
CREATE UNIQUE INDEX "CouponRedemption_orderId_key" ON "CouponRedemption"("orderId");
CREATE INDEX "CouponRedemption_couponId_status_idx" ON "CouponRedemption"("couponId", "status");
CREATE INDEX "CouponRedemption_couponId_buyerMobile_status_idx" ON "CouponRedemption"("couponId", "buyerMobile", "status");
CREATE INDEX "CouponRedemption_campaignId_status_idx" ON "CouponRedemption"("campaignId", "status");

-- ------------------------------------------------------------ Foreign keys
ALTER TABLE "Order"
  ADD CONSTRAINT "Order_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Coupon"
  ADD CONSTRAINT "Coupon_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "Coupon_createdByStaffId_fkey" FOREIGN KEY ("createdByStaffId") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CouponTicketType"
  ADD CONSTRAINT "CouponTicketType_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "CouponTicketType_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "TicketType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CouponTicketPhase"
  ADD CONSTRAINT "CouponTicketPhase_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "CouponTicketPhase_ticketPhaseId_fkey" FOREIGN KEY ("ticketPhaseId") REFERENCES "TicketPhase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CouponRedemption"
  ADD CONSTRAINT "CouponRedemption_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "CouponRedemption_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "CouponRedemption_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "CouponRedemption_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
