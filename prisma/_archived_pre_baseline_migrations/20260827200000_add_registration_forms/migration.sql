-- On Ground Activities -> Registrations: named, shareable forms and the
-- submissions collected through them.
--
-- Additive: two new tables, nothing existing is altered. Any form already
-- saved on SiteSettings.activityFormConfig is carried over into a first
-- RegistrationForm row so nothing built before this is lost.

-- CreateTable
CREATE TABLE "RegistrationForm" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "config" JSONB,
    "organizationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RegistrationForm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RegistrationFormSubmission" (
    "id" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "otpVerified" BOOLEAN NOT NULL DEFAULT false,
    "values" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RegistrationFormSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RegistrationForm_code_key" ON "RegistrationForm"("code");
CREATE INDEX "RegistrationForm_organizationId_idx" ON "RegistrationForm"("organizationId");
CREATE INDEX "RegistrationFormSubmission_formId_idx" ON "RegistrationFormSubmission"("formId");
CREATE INDEX "RegistrationFormSubmission_formId_createdAt_idx" ON "RegistrationFormSubmission"("formId", "createdAt");

-- AddForeignKey
ALTER TABLE "RegistrationForm" ADD CONSTRAINT "RegistrationForm_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "RegistrationFormSubmission" ADD CONSTRAINT "RegistrationFormSubmission_formId_fkey" FOREIGN KEY ("formId") REFERENCES "RegistrationForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Carry over the single form built before forms were named.
INSERT INTO "RegistrationForm" ("id", "name", "code", "config", "createdAt", "updatedAt")
SELECT
    'rf_legacy_singleton',
    'Custom Form',
    'FORM01',
    "activityFormConfig",
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "SiteSettings"
WHERE "id" = 'singleton' AND "activityFormConfig" IS NOT NULL;
