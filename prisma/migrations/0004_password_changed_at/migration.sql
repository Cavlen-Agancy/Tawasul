-- Password reset invalidates older sessions. NULL means the password was never
-- reset since this column was added; existing rows and sessions are untouched.
ALTER TABLE "users" ADD COLUMN "passwordChangedAt" TIMESTAMP(3);
