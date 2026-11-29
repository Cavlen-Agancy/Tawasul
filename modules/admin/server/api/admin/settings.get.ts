import { defineEventHandler, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requirePermission } from '~/server/utils/permissions'

export default defineEventHandler(async (event) => {
  const auth = await requirePermission(event, 'SETTINGS', 'READ')

  const settings = await prisma.settings.findUnique({ where: { id: 'singleton' } })
  if (!settings) {
    throw createError({ statusCode: 404, message: 'Settings not found' })
  }

  // Payment gateway configuration is ADMIN-only and served by
  // /api/admin/payment-gateway; never include it here.
  return {
    id: settings.id,
    platformName: settings.platformName,
    contactEmail: settings.contactEmail,
    contactPhone: settings.contactPhone,
    whatsappNumber: settings.whatsappNumber,
    ...(auth.accountType === 'ADMIN' ? { sessionJoinMode: settings.sessionJoinMode } : {}),
    sessionPricePerHour: Number(settings.sessionPricePerHour),
    defaultSessionDuration: settings.defaultSessionDuration,
    defaultWorkingStart: settings.defaultWorkingStart,
    defaultWorkingEnd: settings.defaultWorkingEnd,
  }
})
