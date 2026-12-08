-- Follow-up to 20260903090000_add_walkin_company_contact_source_name.
-- "Source Name" turned out to only belong to the Company Data import path
-- (app/admin/(shell)/master-data/walk-ins/page.tsx's "Import Existing
-- Data" panel only asks for it once "Company Data" is picked, and requires
-- it there) — the regular per-event Walk-ins import never uses it. Drops
-- the column back off WalkIn; CompanyContact.sourceName is unaffected.
-- IF EXISTS so this is a safe no-op if the prior migration was never
-- deployed.
ALTER TABLE "WalkIn" DROP COLUMN IF EXISTS "sourceName";
