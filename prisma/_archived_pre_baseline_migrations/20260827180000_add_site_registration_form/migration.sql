-- The single platform-wide On Ground Activities registration form. Nullable
-- with no default, so the existing singleton row keeps working unchanged and
-- simply reads as an empty form until it is first saved. Fully additive.

-- AlterTable
ALTER TABLE "SiteSettings" ADD COLUMN "activityFormConfig" JSONB;
