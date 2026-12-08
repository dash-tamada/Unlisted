-- On Ground Activities -> Lucky Draw: an online draw run over the responses
-- to one registration form. Additive only — two new tables, nothing existing
-- is altered.

-- CreateTable
CREATE TABLE "LuckyDraw" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "drawAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "prizes" JSONB,
    "verifiedOnly" BOOLEAN NOT NULL DEFAULT false,
    "drawnAt" TIMESTAMP(3),
    "organizationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LuckyDraw_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LuckyDrawWinner" (
    "id" TEXT NOT NULL,
    "drawId" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "prizeId" TEXT NOT NULL,
    "prizeTitle" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LuckyDrawWinner_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LuckyDraw_code_key" ON "LuckyDraw"("code");
CREATE UNIQUE INDEX "LuckyDraw_formId_key" ON "LuckyDraw"("formId");
CREATE INDEX "LuckyDraw_organizationId_idx" ON "LuckyDraw"("organizationId");
CREATE INDEX "LuckyDraw_status_idx" ON "LuckyDraw"("status");
CREATE INDEX "LuckyDrawWinner_drawId_idx" ON "LuckyDrawWinner"("drawId");

-- AddForeignKey
ALTER TABLE "LuckyDraw" ADD CONSTRAINT "LuckyDraw_formId_fkey" FOREIGN KEY ("formId") REFERENCES "RegistrationForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LuckyDraw" ADD CONSTRAINT "LuckyDraw_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LuckyDrawWinner" ADD CONSTRAINT "LuckyDrawWinner_drawId_fkey" FOREIGN KEY ("drawId") REFERENCES "LuckyDraw"("id") ON DELETE CASCADE ON UPDATE CASCADE;
