import { createError } from 'h3'

/**
 * Standard safe denial for Doctor-panel APIs that fall outside the approved
 * calendar/appointment/session scope. The caller must have already verified
 * the account is a DOCTOR via `requireAuth`.
 */
export function denyDoctorApiScope(): never {
  throw createError({ statusCode: 403, message: 'Forbidden' })
}
