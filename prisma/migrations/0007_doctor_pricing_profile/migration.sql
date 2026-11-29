-- Additive doctor profile fields. Existing rows keep a zero price (legacy global
-- pricing fallback) and a 60-minute default duration; no data is rewritten.
ALTER TABLE "doctors" ADD COLUMN "consultationPriceCents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "doctors" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'EGP';
ALTER TABLE "doctors" ADD COLUMN "sessionDuration" INTEGER NOT NULL DEFAULT 60;
