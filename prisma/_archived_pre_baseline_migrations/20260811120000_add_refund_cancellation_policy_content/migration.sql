-- Free-text content for the public /refund-policy and /cancellation-policy
-- pages, editable from Admin Settings > Site Pages.
ALTER TABLE "SiteSettings" ADD COLUMN "refundPolicyContent" TEXT;
ALTER TABLE "SiteSettings" ADD COLUMN "cancellationPolicyContent" TEXT;
