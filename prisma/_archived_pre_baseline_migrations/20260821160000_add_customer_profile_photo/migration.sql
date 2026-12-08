-- Customer profile photo — set by the customer themselves from /account and
-- stored on Vercel Blob. Nullable with no default, so every existing row
-- keeps working unchanged and simply falls back to the generic person icon.
-- Fully additive: no existing column, table, or default changes.

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN "photoUrl" TEXT;
