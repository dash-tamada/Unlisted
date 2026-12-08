-- Round 2 QA audit (R2-10, R2-14): session revocation, OTP purpose
-- scoping, and high-entropy public order/registration tokens. Only the
-- additive changes this feature needs — deliberately NOT a full
-- `prisma migrate diff` against the live database, which also reported
-- unrelated pre-existing drift (a FaceMatch/FaceConsent/support_temp_staff
-- set of tables and a Campaign.fotoowlEventId column not present in
-- schema.prisma) that this migration does not touch.

-- R2-10: bump to invalidate every outstanding session cookie for the row.
ALTER TABLE "StaffUser" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Customer" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;

-- R2-10: which surface an OTP was issued for. Existing/in-flight rows are
-- short-lived (OTP_TTL_SECONDS) and default to "customer_login" — a
-- pending code from another surface at the moment of migration would need
-- to be re-requested, same as any other in-flight code invalidated by a
-- deploy.
ALTER TABLE "PhoneOtp" ADD COLUMN "purpose" TEXT NOT NULL DEFAULT 'customer_login';

-- R2-14: high-entropy public lookup tokens for Order and EventRegistration
-- — added nullable, backfilled per-row, then made required, same two-step
-- pattern as migration 20260817150000_add_wheel_display_join_token
-- (@default(uuid()) is a Prisma client-side default, not a DB default, so
-- existing rows need an explicit backfill before the column can be made
-- NOT NULL).
ALTER TABLE "Order" ADD COLUMN "publicToken" TEXT;
UPDATE "Order"
SET "publicToken" = md5(random()::text || clock_timestamp()::text || "id")
WHERE "publicToken" IS NULL;
ALTER TABLE "Order" ALTER COLUMN "publicToken" SET NOT NULL;
CREATE UNIQUE INDEX "Order_publicToken_key" ON "Order"("publicToken");

ALTER TABLE "EventRegistration" ADD COLUMN "publicToken" TEXT;
UPDATE "EventRegistration"
SET "publicToken" = md5(random()::text || clock_timestamp()::text || "id")
WHERE "publicToken" IS NULL;
ALTER TABLE "EventRegistration" ALTER COLUMN "publicToken" SET NOT NULL;
CREATE UNIQUE INDEX "EventRegistration_publicToken_key" ON "EventRegistration"("publicToken");
