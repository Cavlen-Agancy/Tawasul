import { defineEventHandler, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requirePermission } from '~/server/utils/permissions'
import { recordAudit } from '~/server/utils/audit'

/**
 * Deletes a patient account (admin, or staff holding PATIENTS:DELETE).
 *
 * The account is deactivated rather than erased: the login stops working
 * immediately (server/middleware/auth.ts re-checks isActive on every request)
 * while bookings, payments and doctor notes stay intact for the clinic's
 * records. A second delete of the same patient returns 404.
 */
export default defineEventHandler(async (event) => {
  await requirePermission(event, 'PATIENTS', 'DELETE')

  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, message: 'Patient ID is required' })
  }

  const patient = await prisma.user.findUnique({
    where: { id },
    select: { id: true, accountType: true, isActive: true },
  })

  if (!patient || patient.accountType !== 'PATIENT' || !patient.isActive) {
    throw createError({ statusCode: 404, message: 'Patient not found' })
  }

  const deleted = await prisma.user.update({
    where: { id },
    data: { isActive: false },
    select: { id: true },
  })

  await recordAudit(event, { action: 'PATIENT_DEACTIVATE', resource: 'PATIENT', resourceId: id, targetUserId: id })

  return { success: true, id: deleted.id, deletedAt: new Date().toISOString() }
})
