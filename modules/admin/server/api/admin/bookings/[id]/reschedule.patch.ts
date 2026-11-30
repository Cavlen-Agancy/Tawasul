import { defineEventHandler, readBody, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requirePermission } from '~/server/utils/permissions'
import { bookingRescheduleSchema } from '~/server/utils/validation'
import { sendEmail, bookingRescheduledTemplate } from '~/server/utils/email'
import { parseDateUTC, formatBookingDateLabel } from '~/server/utils/availability'
import { getAvailableSlots } from '~/server/utils/availability'
import { getAdminAvailableSlots } from '~/server/utils/admin-availability'

/**
 * PATCH /api/admin/bookings/:id/reschedule
 * Moves a booking to another date/time. The new window must be a real open
 * slot for the assigned doctor (or a global open slot when no doctor is
 * assigned yet), so a reschedule can never create a double booking or land
 * outside working hours.
 */
export default defineEventHandler(async (event) => {
  await requirePermission(event, 'APPOINTMENTS', 'UPDATE')

  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, message: 'Booking ID is required' })
  }

  const body = await readBody<unknown>(event).catch(() => undefined)
  const parsed = bookingRescheduleSchema.safeParse(body)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: 'Invalid request' })
  }
  const { date, startTime, endTime } = parsed.data

  if (startTime >= endTime) {
    throw createError({ statusCode: 400, message: 'startTime must be before endTime' })
  }

  const booking = await prisma.booking.findUnique({
    where: { id },
    include: {
      user: { select: { name: true, email: true } },
      doctor: { include: { user: { select: { name: true } } } },
    },
  })

  if (!booking) {
    throw createError({ statusCode: 404, message: 'Booking not found' })
  }
  if (booking.status === 'CANCELLED') {
    throw createError({ statusCode: 400, message: 'Cancelled bookings cannot be rescheduled' })
  }

  if (booking.doctorId) {
    const slots = await getAvailableSlots(date, booking.doctorId, booking.id)
    const match = slots.some((s) => s.startTime === startTime && s.endTime === endTime)
    if (!match) {
      throw createError({
        statusCode: 409,
        message: 'That time is not available for this doctor',
      })
    }
  } else {
    const slots = await getAdminAvailableSlots(date)
    const match = slots.some((s) => s.startTime === startTime && s.endTime === endTime)
    if (!match) {
      throw createError({
        statusCode: 409,
        message: 'That time is not available on the clinic schedule',
      })
    }
  }

  const updated = await prisma.booking.update({
    where: { id },
    data: { date: parseDateUTC(date), startTime, endTime },
  })

  const dateLabel = formatBookingDateLabel(updated.date)
  const timeLabel = `${startTime} – ${endTime}`

  try {
    await sendEmail({
      to: booking.user.email,
      subject: 'Your session has been rescheduled — Tawasul Academy',
      html: bookingRescheduledTemplate(
        booking.user.name,
        booking.doctor?.user.name ?? '',
        dateLabel,
        timeLabel,
      ),
    })
  } catch (error) {
    console.error('[admin] Reschedule email to patient failed:', error)
  }

  return {
    booking: {
      id: updated.id,
      date: parsed.data.date,
      startTime: updated.startTime,
      endTime: updated.endTime,
      status: updated.status,
    },
  }
})
