-- Admin-set names for Customer Master rows. Purely additive: a new table
-- that overrides the derived name for one mobile number. Nothing existing
-- changes, and a number with no row here behaves exactly as before.

-- CreateTable
CREATE TABLE "CustomerProfile" (
    "mobile" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "CustomerProfile_pkey" PRIMARY KEY ("mobile")
);
