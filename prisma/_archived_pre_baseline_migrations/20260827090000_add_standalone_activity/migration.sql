-- Standalone On Ground Activity — a quiz/wheel that belongs to no event.
-- Additive only: NOT NULL with a false default, so every existing Campaign
-- row keeps behaving exactly as it does today (a normal event, never an
-- activity). Nothing about an existing column, index or default changes.

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN "standaloneActivity" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "Campaign_standaloneActivity_idx" ON "Campaign"("standaloneActivity");
