import { defineEventHandler, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requireAuth } from '~/server/utils/auth'
import { recordAudit } from '~/server/utils/audit'

/**
 * POST /api/patient/profile/deletion-request: the patient asks for their
 * account to be deleted. Nothing is erased here: an admin reviews the
 * request and approves it, which anonymises the personal data while
 * bookings, payments and doctor notes stay as the clinic's medical record.
 * Idempotent: a second request while one is pending just reports it.
 */
export default defineEventHandler(async (event) => {
  const auth = requireAuth(event, ['PATIENT'])

  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { id: true, anonymizedAt: true, deletionRequestedAt: true },
  })

  if (!user || user.anonymizedAt) {
    throw createError({ statusCode: 404, message: 'Account not found' })
  }

  if (user.deletionRequestedAt) {
    return { success: true, alreadyRequested: true, requestedAt: user.deletionRequestedAt.toISOString() }
  }

  const requestedAt = new Date()
  await prisma.user.update({
    where: { id: user.id },
    data: { deletionRequestedAt: requestedAt },
  })

  await recordAudit(event, { action: 'PATIENT_DELETION_REQUEST', resource: 'ACCOUNT', resourceId: user.id, targetUserId: user.id })

  return { success: true, alreadyRequested: false, requestedAt: requestedAt.toISOString() }
})
