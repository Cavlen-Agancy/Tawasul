/** Convert a decimal major-unit value to integer minor units without floats. */
export function majorToCents(value: string | number | { toFixed(digits: number): string }): number {
  const text = typeof value === 'object' ? value.toFixed(2) : String(value)
  const [major = '0', fraction = ''] = text.split('.')
  const cents = (BigInt(major) * 100n) + BigInt((fraction + '00').slice(0, 2))
  return Number(cents)
}

/**
 * Authoritative booking amount in minor units. A doctor's configured price is
 * a FLAT per-session price: the patient pays the listed price regardless of
 * the session duration. A doctor with no configured price keeps the legacy
 * global hourly price, prorated by duration.
 */
export function bookingAmountCents(
  doctorPriceCents: number,
  legacyHourlyPrice: string | number | { toFixed(digits: number): string },
  durationMinutes: number,
): number {
  if (doctorPriceCents > 0) return doctorPriceCents
  const hourlyCents = majorToCents(legacyHourlyPrice)
  return Math.round((hourlyCents * durationMinutes) / 60)
}

export function centsToMajorString(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`
}

/**
 * Zero currently means no authoritative price is configured (neither a
 * per-doctor price nor a legacy global price). The model cannot distinguish
 * that from an intentional free consultation, so callers show an explicit
 * "not set" message instead of implying a later quote or "free".
 */
export function configuredPriceLabel(cents: number, currency: string): string | null {
  if (!Number.isFinite(cents) || cents <= 0) return null
  return `${centsToMajorString(cents)} ${currency || 'EGP'}`
}
