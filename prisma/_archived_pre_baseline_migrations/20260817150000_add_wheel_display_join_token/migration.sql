-- Adds WheelDisplaySession.joinToken (rotating per-QR token, see schema.prisma
-- comment). @default(cuid()) is a Prisma *client-side* default, not a DB
-- default, so existing rows need an explicit backfill before the column can
-- be made NOT NULL — same two-step pattern Prisma's own generator uses for
-- adding a required column to a non-empty table. md5(random()::text || ...)
-- needs no Postgres extension (unlike gen_random_uuid(), which requires
-- pgcrypto) and is more than unique enough for this — it's an anti-collision
-- token, not a cryptographic secret.

-- AlterTable
ALTER TABLE "WheelDisplaySession" ADD COLUMN "joinToken" TEXT;

-- Backfill: give every existing row (from testing prior to this migration)
-- its own distinct token instead of leaving them NULL.
UPDATE "WheelDisplaySession"
SET "joinToken" = md5(random()::text || clock_timestamp()::text || "id")
WHERE "joinToken" IS NULL;

ALTER TABLE "WheelDisplaySession" ALTER COLUMN "joinToken" SET NOT NULL;
