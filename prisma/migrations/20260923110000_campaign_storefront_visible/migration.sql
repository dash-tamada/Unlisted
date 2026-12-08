-- Storefront visibility switch (independent of Go Live). Additive; defaults true.
ALTER TABLE "Campaign" ADD COLUMN IF NOT EXISTS "storefrontVisible" BOOLEAN NOT NULL DEFAULT true;
