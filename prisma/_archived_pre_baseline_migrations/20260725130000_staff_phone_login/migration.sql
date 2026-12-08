-- Staff accounts move from email + PIN to a Firebase-verified mobile
-- number, matching the storefront Customer login pattern — no password to
-- manage. Existing accounts were identified by email, which no longer
-- applies under the new model, so they're removed here; an admin re-adds
-- each staff member with their name + mobile number afterward. FK actions
-- already in place (StaffAssignment ON DELETE CASCADE; WalkIn/EventRegistration
-- snapshot fields ON DELETE SET NULL) handle the cleanup safely — walk-in
-- and registration history keeps its collectedByName/approvedByName/
-- checkedInByName text snapshots regardless.
DELETE FROM "StaffUser";

ALTER TABLE "StaffUser" DROP COLUMN "email";
ALTER TABLE "StaffUser" DROP COLUMN "pinHash";
ALTER TABLE "StaffUser" ADD COLUMN     "mobile" TEXT NOT NULL;

CREATE UNIQUE INDEX "StaffUser_mobile_key" ON "StaffUser"("mobile");
