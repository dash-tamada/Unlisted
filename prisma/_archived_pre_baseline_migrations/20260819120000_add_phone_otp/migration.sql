-- WhatsApp OTP login (RichAutomate) — adds the PhoneOtp table backing both
-- the storefront Customer login and the Staff login's new WhatsApp OTP
-- option. Fully additive — no existing column, table, or default changes.

-- CreateTable
CREATE TABLE "PhoneOtp" (
  "id"         TEXT NOT NULL,
  "phone"      TEXT NOT NULL,
  "codeHash"   TEXT NOT NULL,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt"  TIMESTAMP(3) NOT NULL,
  "attempts"   INTEGER NOT NULL DEFAULT 0,
  "verified"   BOOLEAN NOT NULL DEFAULT false,
  "verifiedAt" TIMESTAMP(3),
  CONSTRAINT "PhoneOtp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PhoneOtp_phone_createdAt_idx" ON "PhoneOtp"("phone", "createdAt");
