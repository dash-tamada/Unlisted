-- Email+password Customer accounts, alongside the existing phone-OTP ones.

-- Phone becomes optional: an email+password account has no mobile number.
-- Postgres allows many NULLs under a UNIQUE index, so the existing
-- "Customer_mobile_key" unique constraint stays valid.
ALTER TABLE "Customer" ALTER COLUMN "mobile" DROP NOT NULL;

-- Login credentials. loginEmail is the (lowercased, unique) identity for
-- password accounts — separate from the unverified convenience "email".
-- passwordHash is a bcrypt hash; NULL for phone-only accounts.
ALTER TABLE "Customer" ADD COLUMN "loginEmail" TEXT;
ALTER TABLE "Customer" ADD COLUMN "passwordHash" TEXT;

CREATE UNIQUE INDEX "Customer_loginEmail_key" ON "Customer"("loginEmail");
