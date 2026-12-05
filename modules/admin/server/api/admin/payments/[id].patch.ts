import { defineEventHandler, readBody, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requirePermission } from '~/server/utils/permissions'
import { adminPaymentActionSchema } from '~/server/utils/validation'
import {
  sendEmail,
  bookingConfirmationTemplate,
  bookingCancellationTemplate,
} from '~/server/utils/email'
import { recordAudit } from '~/server/utils/audit'
import { formatBookingDateLabel } from '~/server/utils/availability'
import { findDoctorConflict } from '~/server/utils/admin-booking-ops'

/**
 * PATCH /api/admin/payments/:id
 * Records what happened to one transaction when the gateway itself cannot tell
 * us (no keys configured, a stuck PENDING row, an offline refund):
 *   mark-paid  PENDING  -> SUCCESS, and confirms the booking when the slot is free
 *   void       PENDING  -> FAILED (releases the hold, unblocks gateway settings)
 *   refund     SUCCESS  -> REFUNDED and cancels the booking
 *
 * No money moves here. A refund still has to be issued in the gateway dashboard;
 * this only records it so the panel and the patient record agree.
 */
export default defineEventHandler(async (event) => {
  await requirePermission(event, 'PAYMENTS', 'UPDATE')

  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, message: 'Payment ID is required' })
  }

  const body = await readBody<unknown>(event).catch(() => undefined)
  const parsed = adminPaymentActionSchema.safeParse(body)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: 'Invalid request' })
  }
  const { action } = parsed.data

  const payment = await prisma.payment.findUnique({
    where: { id },
    include: {
      booking: {
        include: {
          user: { select: { name: true, email: true } },
          doctor: { include: { user: { select: { name: true, email: true } } } },
        },
      },
    },
  })

  if (!payment) {
    throw createError({ statusCode: 404, message: 'Payment not found' })
  }

  const booking = payment.booking
  let bookingStatus = booking.status

  if (action === 'mark-paid') {
    if (payment.status !== 'PENDING') {
      throw createError({ statusCode: 400, message: 'Only pending payments can be marked as paid' })
    }

    await prisma.payment.update({ where: { id }, data: { status: 'SUCCESS' } })

    if (booking.status === 'PENDING') {
      if (!booking.doctorId || !booking.doctor) {
        // No doctor to confirm against yet: keep it PENDING and visible in the
        // pending queue instead of confirming a booking nobody can deliver.
        bookingStatus = booking.status
      } else {
        const conflict = await findDoctorConflict({
          doctorId: booking.doctorId,
          date: booking.date,
          startTime: booking.startTime,
          endTime: booking.endTime,
          excludeBookingId: booking.id,
        })
        bookingStatus = conflict ? 'IN_REVIEW' : 'CONFIRMED'
        await prisma.booking.update({
          where: { id: booking.id },
          data: {
            status: conflict ? 'IN_REVIEW' : 'CONFIRMED',
            holdExpiresAt: null,
          },
        })

        if (!conflict) {
          const dateLabel = formatBookingDateLabel(booking.date)
          const timeLabel = `${booking.startTime} – ${booking.endTime}`
          const service = booking.sessionType === 'IN_CLINIC' ? 'In-Clinic Session' : booking.service
          try {
            await sendEmail({
              to: booking.user.email,
              subject: 'Your session is confirmed — Tawasul Academy',
              html: bookingConfirmationTemplate(
                booking.user.name,
                booking.doctor.user.name,
                dateLabel,
                timeLabel,
                service,
              ),
            })
          } catch (error) {
            console.error('[admin] Confirmation email after manual payment failed:', error)
          }
        }
      }
    }
  } else if (action === 'void') {
    if (payment.status !== 'PENDING') {
      throw createError({ statusCode: 400, message: 'Only pending payments can be voided' })
    }
    await prisma.payment.update({ where: { id }, data: { status: 'FAILED' } })
  } else {
    if (payment.status !== 'SUCCESS') {
      throw createError({ statusCode: 400, message: 'Only successful payments can be refunded' })
    }
    await prisma.payment.update({ where: { id }, data: { status: 'REFUNDED' } })

    if (booking.status !== 'CANCELLED') {
      await prisma.booking.update({ where: { id: booking.id }, data: { status: 'CANCELLED' } })
      bookingStatus = 'CANCELLED'

      try {
        await sendEmail({
          to: booking.user.email,
          subject: 'Your Tawasul Academy session has been cancelled',
          html: bookingCancellationTemplate(
            booking.user.name,
            booking.doctor?.user.name ?? '',
            formatBookingDateLabel(booking.date),
            `${booking.startTime} – ${booking.endTime}`,
          ),
        })
      } catch (error) {
        console.error('[admin] Refund cancellation email failed:', error)
      }
    }
  }

  const updated = await prisma.payment.findUnique({ where: { id } })
  await recordAudit(event, { action: `PAYMENT_${action.toUpperCase().replace('-', '_')}`, resource: 'PAYMENT', resourceId: id, targetUserId: booking.userId, details: { from: payment.status, to: updated?.status ?? null, bookingId: booking.id } })

  return {
    payment: { id, status: updated?.status ?? payment.status },
    booking: { id: booking.id, status: bookingStatus },
  }
})
