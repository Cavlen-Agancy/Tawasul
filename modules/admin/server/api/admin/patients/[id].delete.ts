import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { defineEventHandler, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requirePermission } from '~/server/utils/permissions'
import { recordAudit } from '~/server/utils/audit'
import { hashPassword } from '~/server/utils/auth'

/**
 * Deletes a patient account (admin, or staff holding PATIENTS:DELETE).
 *
 * Without a deletion request from the patient, the account is deactivated:
 * the login stops working immediately (server/middleware/auth.ts re-checks
 * isActive on every request) while bookings, payments and doctor notes stay
 * intact for the clinic's records.
 *
 * When the patient has asked for deletion (deletionRequestedAt set), the
 * delete is the admin approval of that request: name, email, phone and
 * profile photo are erased or anonymised, the password is replaced with a
 * random one and the account is deactivated. Bookings, payments and doctor
 * notes are kept as the clinic's medical record, linked to the anonymised
 * account. A second delete of the same patient returns 404.
 */
export default defineEventHandler(async (event) => {
  await requirePermission(event, 'PATIENTS', 'DELETE')

  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, message: 'Patient ID is required' })
  }

  const patient = await prisma.user.findUnique({
    where: { id },
    select: { id: true, accountType: true, isActive: true, photo: true, deletionRequestedAt: true },
  })

  if (!patient || patient.accountType !== 'PATIENT' || !patient.isActive) {
    throw createError({ statusCode: 404, message: 'Patient not found' })
  }

  if (patient.deletionRequestedAt) {
    // Admin approval of the patient's deletion request: erase personal data.
    const anonymizedEmail = `deleted-${patient.id}@deleted.invalid`
    await prisma.user.update({
      where: { id },
      data: {
        name: 'Deleted patient',
        email: anonymizedEmail,
        phone: null,
        photo: null,
        password: await hashPassword(randomBytes(32).toString('hex')),
        emailVerified: false,
        emailVerificationToken: null,
        emailVerificationExpiry: null,
        passwordResetToken: null,
        passwordResetExpiry: null,
        isActive: false,
        anonymizedAt: new Date(),
      },
      select: { id: true },
    })

    // Best effort: remove the stored profile photo file, if any.
    if (patient.photo) {
      try {
        const filename = path.basename(patient.photo)
        const uploadDir = process.env.UPLOAD_PATH || './uploads'
        const fullPath = path.join(uploadDir, 'patients', filename)
        if (path.dirname(fullPath) === path.join(uploadDir, 'patients') && fs.existsSync(fullPath)) {
          fs.unlinkSync(fullPath)
        }
      } catch {
        // The reference is already gone from the account; a leftover file is harmless.
      }
    }

    await recordAudit(event, {
      action: 'PATIENT_ANONYMIZE',
      resource: 'PATIENT',
      resourceId: id,
      targetUserId: id,
      details: { requestedAt: patient.deletionRequestedAt.toISOString() },
    })

    return { success: true, id, anonymized: true, deletedAt: new Date().toISOString() }
  }

  const deleted = await prisma.user.update({
    where: { id },
    data: { isActive: false },
    select: { id: true },
  })

  await recordAudit(event, { action: 'PATIENT_DEACTIVATE', resource: 'PATIENT', resourceId: id, targetUserId: id })

  return { success: true, id: deleted.id, anonymized: false, deletedAt: new Date().toISOString() }
})
