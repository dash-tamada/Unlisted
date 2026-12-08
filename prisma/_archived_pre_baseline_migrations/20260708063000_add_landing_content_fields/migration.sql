-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "logoUrl" TEXT,
ADD COLUMN     "organizerName" TEXT,
ADD COLUMN     "subtitle" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "themeColor" TEXT,
ADD COLUMN     "ctaText" TEXT,
ADD COLUMN     "estimatedMinutes" INTEGER,
ADD COLUMN     "startDate" TIMESTAMP(3),
ADD COLUMN     "endDate" TIMESTAMP(3),
ADD COLUMN     "prizes" JSONB,
ADD COLUMN     "rules" JSONB,
ADD COLUMN     "faq" JSONB,
ADD COLUMN     "footerLinks" JSONB;
