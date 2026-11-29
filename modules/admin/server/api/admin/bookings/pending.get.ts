import { defineEventHandler } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requirePermission } from '~/server/utils/permissions'
import { formatDateUTC } from '~/server/utils/availability'

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'APPOINTMENTS', 'READ')

  // Legacy assignment queue only. Doctor-selected online bookings stay PENDING
  // while payment is unverified and must never be offered for reassignment.
  const bookings = await prisma.booking.findMany({
    where: { status: 'PENDING', doctorId: null },
    orderBy: { date: 'asc' },
    include: {
      user: { select: { name: true, email: true, phone: true } },
    },
  })

  return {
    bookings: bookings.map((b) => ({
      id: b.id,
      patientName: b.user.name,
      patientEmail: b.user.email,
      patientPhone: b.user.phone ?? '',
      date: formatDateUTC(b.date),
      startTime: b.startTime,
      endTime: b.endTime,
      status: b.status,
      createdAt: b.createdAt,
    })),
  }
})