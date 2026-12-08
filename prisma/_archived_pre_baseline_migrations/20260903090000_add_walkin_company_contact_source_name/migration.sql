-- Adds the "Source Name" field to the Import Existing Data panel
-- (components: app/admin/(shell)/master-data/walk-ins/page.tsx). Captures
-- where an imported row originally came from (e.g. "Old Paper Register",
-- "Instagram DMs") — entered once for the whole uploaded file, with an
-- optional per-row "Source Name" column in the sheet overriding it row by
-- row. Nullable and additive, so existing rows (and live desk check-ins,
-- which never set it) are unaffected.
ALTER TABLE "WalkIn" ADD COLUMN IF NOT EXISTS "sourceName" TEXT;
ALTER TABLE "CompanyContact" ADD COLUMN IF NOT EXISTS "sourceName" TEXT;
