-- Item 12: patient-requested, admin-approved account deletion.
-- deletionRequestedAt: when the patient asked for deletion.
-- anonymizedAt: when an admin approved and personal data was erased.
ALTER TABLE "users"
  ADD COLUMN "deletionRequestedAt" TIMESTAMP(3),
  ADD COLUMN "anonymizedAt" TIMESTAMP(3);
