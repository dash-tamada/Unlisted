-- AlterTable: storefront card fields on Campaign
ALTER TABLE "Campaign" ADD COLUMN     "category" TEXT,
ADD COLUMN     "venue" TEXT;

-- AlterTable: registration approval workflow fields on EventRegistration
ALTER TABLE "EventRegistration" ADD COLUMN     "corporateEmail" TEXT,
ADD COLUMN     "linkedinUrl" TEXT,
ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedByStaffId" TEXT,
ADD COLUMN     "approvedByName" TEXT;

-- Existing rows were created under the old REGISTERED/CHECKED_IN lifecycle
-- (no approval step existed yet), so their tickets were already handed out.
-- Treat them as already approved rather than retroactively hiding a QR code
-- someone already has.
UPDATE "EventRegistration" SET "status" = 'APPROVED' WHERE "status" = 'REGISTERED';

ALTER TABLE "EventRegistration" ALTER COLUMN "status" SET DEFAULT 'PENDING';

-- CreateIndex
CREATE INDEX "EventRegistration_campaignId_status_idx" ON "EventRegistration"("campaignId", "status");

-- AddForeignKey
ALTER TABLE "EventRegistration" ADD CONSTRAINT "EventRegistration_approvedByStaffId_fkey" FOREIGN KEY ("approvedByStaffId") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Customer_mobile_key" ON "Customer"("mobile");

-- CreateTable
CREATE TABLE "Advertisement" (
    "id" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "linkUrl" TEXT,
    "title" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Advertisement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Advertisement_active_order_idx" ON "Advertisement"("active", "order");

-- Seed the phone-based admin account. Upserted so this is safe to run
-- whether or not this number has signed in before — if a Customer row for
-- it already exists (from a previous storefront login), this just flips
-- isAdmin on; otherwise it creates the row outright.
INSERT INTO "Customer" ("id", "mobile", "isAdmin", "createdAt", "updatedAt")
VALUES (
  'seed-admin-9948745014',
  '+919948745014',
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
)
ON CONFLICT ("mobile") DO UPDATE SET "isAdmin" = true, "updatedAt" = CURRENT_TIMESTAMP;
