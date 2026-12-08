-- Optional per-draw artwork (logo + background) so the public draw page can
-- be customised independently of the linked form's images.
ALTER TABLE "LuckyDraw" ADD COLUMN "theme" JSONB;
