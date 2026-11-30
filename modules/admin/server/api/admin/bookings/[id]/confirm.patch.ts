import { defineEventHandler, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requirePermission } from '~/server/utils/permissions'
import { sendEmail, bookingConfirmationTemplate } from '~/server/utils/email'
import { formatDateUTC, formatBookingDateLabel } from '~/server/utils/availability'
import { findDoctorConflict } from '~/server/utils/admin-booking-ops'

/**
 * PATCH /api/admin/bookings/:id/confirm
 * Manual confirmation of a PENDING booking (phone booking, cash payment, or a
 * verified payment the gateway never delivered). A doctor must be assigned and
 * the slot must still be free.
 */
export default defineEventHandler(async (event) => {
  await requirePermission(event, 'APPOINTMENTS', 'UPDATE')

  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, message: 'Booking ID is required' })
  }

  const booking = await prisma.booking.findUnique({
    where: { id },
    include: {
      user: { select: { name: true, email: true } },
      doctor: { include: { user: { select: { name: true, email: true } } } },
      payment: true,
    },
  })

  if (!booking) {
    throw createError({ statusCode: 404, message: 'Booking not found' })
  }

  if (booking.status === 'CONFIRMED') {
    return { booking: { id: booking.id, status: booking.status }, alreadyConfirmed: true }
  }

  if (booking.status !== 'PENDING') {
    throw createError({ statusCode: 400, message: 'Only pending bookings can be confirmed' })
  }

  if (!booking.doctorId || !booking.doctor) {
    throw createError({ statusCode: 400, message: 'Assign a doctor before confirming this booking' })
  }

  const conflict = await findDoctorConflict({
    doctorId: booking.doctorId,
    date: booking.date,
    startTime: booking.startTime,
    endTime: booking.endTime,
    excludeBookingId: booking.id,
  })
  if (conflict) {
    throw createError({
      statusCode: 409,
      message: `This doctor already has a booking from ${conflict.startTime} to ${conflict.endTime}`,
    })
  }

  const updated = await prisma.booking.update({
    where: { id },
    data: { status: 'CONFIRMED', holdExpiresAt: null },
  })

  const dateLabel = formatBookingDateLabel(booking.date)
  const timeLabel = `${booking.startTime} – ${booking.endTime}`
  const doctorName = booking.doctor.user.name
  const service = booking.sessionType === 'IN_CLINIC' ? 'In-Clinic Session' : booking.service

  try {
    await sendEmail({
      to: booking.user.email,
      subject: 'Your session is confirmed — Tawasul Academy',
      html: bookingConfirmationTemplate(booking.user.name, doctorName, dateLabel, timeLabel, service),
    })
  } catch (error) {
    console.error('[admin] Confirmation email to patient failed:', error)
  }

  return {
    booking: { id: updated.id, status: updated.status, date: formatDateUTC(updated.date) },
  }
})
