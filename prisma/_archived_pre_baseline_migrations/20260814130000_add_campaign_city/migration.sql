-- Adds Campaign.city — a required field on the Event Partner "Submit for
-- Approval" checklist (spec section 7) and a column on the Super Admin
-- Event Approvals table (spec section 8). Nullable/additive, so every
-- existing campaign is unaffected until an admin fills it in.

ALTER TABLE "Campaign" ADD COLUMN "city" TEXT;
