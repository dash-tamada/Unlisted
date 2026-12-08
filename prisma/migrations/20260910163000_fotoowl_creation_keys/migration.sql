CREATE TABLE "FotoowlCreationKey" (
  "campaignId" TEXT NOT NULL,
  "shareKey" TEXT NOT NULL,
  "expectedName" TEXT NOT NULL,
  "expectedDate" TEXT NOT NULL,
  CONSTRAINT "FotoowlCreationKey_pkey" PRIMARY KEY ("campaignId")
);
CREATE UNIQUE INDEX "FotoowlCreationKey_shareKey_key" ON "FotoowlCreationKey"("shareKey");
ALTER TABLE "FotoowlCreationKey" ENABLE ROW LEVEL SECURITY;
