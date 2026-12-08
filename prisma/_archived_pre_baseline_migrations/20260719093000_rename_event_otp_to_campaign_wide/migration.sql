-- RenameColumn
-- eventOtpRequired only ever gated the Event Registration flow's contact
-- number verification. It's now a campaign-wide switch covering both the
-- quiz/wheel registration flow and event registration, so it's renamed to
-- reflect that broader scope. Existing values (default true) carry over
-- unchanged.
ALTER TABLE "Campaign" RENAME COLUMN "eventOtpRequired" TO "otpVerificationRequired";
