BEGIN;

ALTER TABLE "Campaign"
  ADD COLUMN "fotoowlSyncStatus" TEXT NOT NULL DEFAULT 'NONE',
  ADD COLUMN "fotoowlSyncStartedAt" TIMESTAMP(3),
  ADD COLUMN "fotoowlSyncError" TEXT;

CREATE UNIQUE INDEX "Campaign_fotoowlEventId_key" ON "Campaign"("fotoowlEventId");

CREATE TABLE "FotoowlSyncedGallery" (
  "eventId" INTEGER NOT NULL,
  "campaignId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FotoowlSyncedGallery_pkey" PRIMARY KEY ("eventId")
);
INSERT INTO "FotoowlSyncedGallery" ("eventId", "campaignId")
SELECT "fotoowlEventId", "id" FROM "Campaign" WHERE "fotoowlEventId" IS NOT NULL;
UPDATE "Campaign" SET "fotoowlSyncStatus" = 'LINKED' WHERE "fotoowlEventId" IS NOT NULL;

CREATE TABLE "FotoowlSyncCursor" (
  "id" TEXT NOT NULL DEFAULT 'singleton',
  "page" INTEGER NOT NULL DEFAULT 0,
  "offset" INTEGER NOT NULL DEFAULT 0,
  "leaseToken" TEXT,
  "leaseUntil" TIMESTAMP(3),
  "lastSyncedAt" TIMESTAMP(3),
  CONSTRAINT "FotoowlSyncCursor_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "FotoowlSyncedGallery" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FotoowlSyncCursor" ENABLE ROW LEVEL SECURITY;

COMMIT;
