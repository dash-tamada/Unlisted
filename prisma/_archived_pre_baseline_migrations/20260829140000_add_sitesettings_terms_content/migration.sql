-- Editable Terms & Conditions page content (Admin Settings > Site Pages),
-- shown on the public /terms page linked from the footer.
ALTER TABLE "SiteSettings" ADD COLUMN "termsContent" TEXT;
