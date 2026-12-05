import { defineEventHandler, getQuery } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requirePermission } from '~/server/utils/permissions'
import { recordAudit } from '~/server/utils/audit'
import { formatDateUTC } from '~/server/utils/availability'

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'PATIENTS', 'READ')

  const query = getQuery(event)
  const search = typeof query.search === 'string' ? query.search.trim() : ''
  await recordAudit(event, { action: 'PATIENT_LIST', resource: 'PATIENT', details: { searched: Boolean(search) } })

  const patients = await prisma.user.findMany({
    where: {
      accountType: 'PATIENT',
      isActive: true,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      photo: true,
      isActive: true,
      deletionRequestedAt: true,
      anonymizedAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  })

  const patientIds = patients.map((p) => p.id)

  const [counts, lastDates] = await Promise.all([
    prisma.booking.groupBy({
      by: ['userId'],
      where: { status: 'CONFIRMED', userId: { in: patientIds } },
      _count: { _all: true },
    }),
    prisma.booking.groupBy({
      by: ['userId'],
      where: { status: 'CONFIRMED', userId: { in: patientIds } },
      _max: { date: true },
    }),
  ])

  const countMap = new Map(counts.map((c) => [c.userId, c._count._all]))
  const lastMap = new Map(lastDates.map((c) => [c.userId, c._max.date]))

  return {
    patients: patients.map((p) => ({
      id: p.id,
      name: p.name,
      email: p.email,
      phone: p.phone,
      photo: p.photo,
      totalSessions: countMap.get(p.id) ?? 0,
      lastSessionDate: lastMap.get(p.id) ? formatDateUTC(lastMap.get(p.id) as Date) : null,
      deletionRequestedAt: p.deletionRequestedAt,
      anonymizedAt: p.anonymizedAt,
      createdAt: p.createdAt,
    })),
  }
})
