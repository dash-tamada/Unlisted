-- Free-text content for the public /about, /contact, /privacy pages,
-- editable from Admin Settings > Site Pages.
ALTER TABLE "SiteSettings" ADD COLUMN "aboutContent" TEXT;
ALTER TABLE "SiteSettings" ADD COLUMN "contactContent" TEXT;
ALTER TABLE "SiteSettings" ADD COLUMN "privacyContent" TEXT;
