-- Customer.email exists in schema.prisma and is read/written by
-- /api/public/auth/me and /api/public/auth/profile, but no earlier migration
-- ever created the column (production got it via `prisma db push`). Any
-- environment built with `prisma migrate deploy` — a fresh branch, a rebuild,
-- a new staging env — 500s on those routes with P2022 without this.
-- IF NOT EXISTS so it is a safe no-op where the column already exists.
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "email" TEXT;
