import { defineEventHandler, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requirePermission } from '~/server/utils/permissions'
import { sendEmail, bookingCancellationTemplate } from '~/server/utils/email'
import { recordAudit } from '~/server/utils/audit'
import { formatDateUTC } from '~/server/utils/availability'

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'APPOINTMENTS', 'DELETE')

  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, message: 'Booking ID is required' })
  }

  const booking = await prisma.booking.findUnique({
    where: { id },
    include: {
      user: { select: { name: true, email: true } },
      doctor: { include: { user: { select: { name: true } } } },
      payment: true,
    },
  })

  if (!booking) {
    throw createError({ statusCode: 404, message: 'Booking not found' })
  }

  if (booking.status === 'CANCELLED') {
    throw createError({ statusCode: 400, message: 'Booking is already cancelled' })
  }

  // A cancellation must leave no live charge behind: a captured payment is
  // recorded as refunded, and a still-pending gateway hold is voided (FAILED)
  // so it stops blocking the slot and the payment-gateway settings.
  const [, refunded, voided] = await prisma.$transaction([
    prisma.booking.update({ where: { id }, data: { status: 'CANCELLED', holdExpiresAt: null } }),
    prisma.payment.updateMany({
      where: { bookingId: id, status: 'SUCCESS' },
      data: { status: 'REFUNDED' },
    }),
    prisma.payment.updateMany({
      where: { bookingId: id, status: 'PENDING' },
      data: { status: 'FAILED' },
    }),
  ])

  await recordAudit(event, { action: 'BOOKING_CANCEL', resource: 'PAYMENT', resourceId: booking.payment?.id ?? null, targetUserId: booking.userId, details: { bookingId: id, paymentsMarkedRefunded: refunded.count, paymentsVoided: voided.count } })

  try {
    await sendEmail({
      to: booking.user.email,
      subject: 'Your Tawasul Academy session has been cancelled',
      html: bookingCancellationTemplate(
        booking.user.name,
        booking.doctor?.user?.name ?? '',
        formatDateUTC(booking.date),
        `${booking.startTime} – ${booking.endTime}`,
        refunded.count > 0,
      ),
    })
  } catch (error) {
    console.error('[admin] Booking cancellation email could not be sent:', error)
  }

  return {
    message: 'Booking cancelled successfully',
    paymentsRefunded: refunded.count,
    ...(refunded.count > 0
      ? { refundNote: 'The payment is marked as refunded but no money was returned automatically. Return it manually (gateway dashboard or directly to the patient).' }
      : {}),
    paymentsVoided: voided.count,
  }
})
