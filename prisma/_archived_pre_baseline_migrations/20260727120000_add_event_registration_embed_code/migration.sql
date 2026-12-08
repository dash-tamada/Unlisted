-- Admin-pasted embed code for an external payment/ticket-selection app;
-- participants are redirected there after OTP verification when set.
ALTER TABLE "Campaign" ADD COLUMN "eventRegistrationEmbedCode" TEXT;
