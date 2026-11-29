import { defineEventHandler } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requirePermission } from '~/server/utils/permissions'
import { formatDateUTC } from '~/server/utils/availability'

/**
 * Authorized admin view of successful payments that could not safely confirm
 * a booking (expired hold or slot conflict). No payment secrets are returned.
 */
export default defineEventHandler(async (event) => {
  await requirePermission(event, 'APPOINTMENTS', 'READ')

  const bookings = await prisma.booking.findMany({
    where: {
      OR: [
        { status: 'IN_REVIEW' },
        {
          status: 'PENDING',
          holdExpiresAt: { lte: new Date() },
          payment: { status: 'SUCCESS' },
        },
      ],
    },
    orderBy: { createdAt: 'desc' },
    include: {
      user: { select: { name: true } },
      doctor: { include: { user: { select: { name: true } } } },
    },
  })

  return {
    exceptions: bookings.map((b) => ({
      id: b.id,
      patientName: b.user.name,
      doctorName: b.doctor?.user.name ?? null,
      date: formatDateUTC(b.date),
      startTime: b.startTime,
      endTime: b.endTime,
      status: b.status,
      paymentStatus: b.payment?.status ?? null,
      reason: b.notes || 'payment_requires_review',
    })),
  }
})
