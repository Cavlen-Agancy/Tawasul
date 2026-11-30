import { defineEventHandler } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requirePermission } from '~/server/utils/permissions'
import { formatDateUTC } from '~/server/utils/availability'

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'APPOINTMENTS', 'READ')

  // Every PENDING booking is staff work: either a doctor still needs to be
  // assigned (legacy requests) or the payment never completed and the request
  // is sitting in limbo. Filtering to doctorId: null used to hide the second
  // group entirely, which is why the queue showed 0 while a pending booking
  // was on the calendar.
  const bookings = await prisma.booking.findMany({
    where: { status: 'PENDING' },
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    include: {
      user: { select: { name: true, email: true, phone: true } },
      doctor: { include: { user: { select: { name: true } } } },
      payment: { select: { status: true, amount: true, currency: true } },
    },
  })

  return {
    bookings: bookings.map((b) => ({
      id: b.id,
      patientName: b.user.name,
      patientEmail: b.user.email,
      patientPhone: b.user.phone ?? '',
      doctorId: b.doctorId,
      doctorName: b.doctor?.user.name ?? null,
      date: formatDateUTC(b.date),
      startTime: b.startTime,
      endTime: b.endTime,
      service: b.sessionType === 'IN_CLINIC' ? 'In-Clinic Session' : b.service,
      sessionType: b.sessionType,
      status: b.status,
      paymentStatus: b.payment?.status ?? null,
      amount: b.payment ? Number(b.payment.amount) : null,
      currency: b.payment?.currency ?? null,
      holdExpiresAt: b.holdExpiresAt,
      createdAt: b.createdAt,
    })),
  }
})
