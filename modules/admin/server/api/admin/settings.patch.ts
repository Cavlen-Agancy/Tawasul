import { defineEventHandler, readBody, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requirePermission } from '~/server/utils/permissions'
import { settingsPatchSchema, validationMessage } from '~/server/utils/validation'

export default defineEventHandler(async (event) => {
  const auth = await requirePermission(event, 'SETTINGS', 'UPDATE')

  const body = await readBody<unknown>(event).catch(() => undefined)
  const parsed = settingsPatchSchema.safeParse(body)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: validationMessage(parsed.error) })
  }

  if (parsed.data.sessionJoinMode !== undefined && auth.accountType !== 'ADMIN') {
    throw createError({ statusCode: 403, message: 'Admin access required' })
  }

  const data: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value === undefined) continue
    // Gateway fields belong to the dedicated ADMIN-only endpoint.
    if (key.startsWith('paymentGateway') || key === 'paymentIntegrationId' || key === 'paymentConfigVersion') continue
    data[key] = value
  }

  const settings = await prisma.settings.upsert({
    where: { id: 'singleton' },
    create: { id: 'singleton', ...(data as Record<string, never>) },
    update: data,
  })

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
