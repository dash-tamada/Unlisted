-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "type" TEXT NOT NULL DEFAULT 'QUIZ',
ADD COLUMN     "wheelImageUrl" TEXT,
ADD COLUMN     "wheelSegments" JSONB;

-- AlterTable
ALTER TABLE "Attempt" ADD COLUMN     "rewardWon" TEXT;
