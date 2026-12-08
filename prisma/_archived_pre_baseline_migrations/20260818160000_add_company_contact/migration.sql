-- Master Data "Walk-ins" tab -> "Company Data" bulk import — adds the
-- CompanyContact table, a general-purpose contact list that isn't tied to
-- any one event (unlike WalkIn, which always requires a real campaignId).
-- Fully additive — no existing column, table, or default changes, and no
-- foreign keys, so this table is never affected by any Campaign deletion.

-- CreateTable
CREATE TABLE "CompanyContact" (
  "id"             TEXT NOT NULL,
  "fullName"       TEXT NOT NULL,
  "mobile"         TEXT NOT NULL,
  "age"            INTEGER,
  "gender"         TEXT,
  "eventName"      TEXT,
  "notes"          TEXT,
  "importedByName" TEXT,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CompanyContact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CompanyContact_mobile_idx" ON "CompanyContact"("mobile");
