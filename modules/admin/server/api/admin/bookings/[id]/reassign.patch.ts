import { defineEventHandler, readBody, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requirePermission } from '~/server/utils/permissions'
import { assignDoctorSchema } from '~/server/utils/validation'
import { sendEmail, bookingConfirmationTemplate } from '~/server/utils/email'
import { formatBookingDateLabel } from '~/server/utils/availability'
import { findDoctorConflict } from '~/server/utils/admin-booking-ops'

/**
 * PATCH /api/admin/bookings/:id/reassign
 * Moves an existing booking to another doctor (sick leave, specialty change,
 * cover). The booking keeps its status; the new doctor must be active and free
 * for the same window.
 */
export default defineEventHandler(async (event) => {
  await requirePermission(event, 'APPOINTMENTS', 'UPDATE')

  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, message: 'Booking ID is required' })
  }

  const body = await readBody<unknown>(event).catch(() => undefined)
  const parsed = assignDoctorSchema.safeParse(body)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: 'Invalid request' })
  }
  const { doctorId } = parsed.data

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
    throw createError({ statusCode: 400, message: 'Cancelled bookings cannot be reassigned' })
  }
  if (booking.doctorId === doctorId) {
    return { booking: { id: booking.id, doctorId, status: booking.status } }
  }

  const doctor = await prisma.doctor.findUnique({
    where: { id: doctorId },
    include: { user: { select: { name: true, email: true } } },
  })
  if (!doctor || !doctor.isActive) {
    throw createError({ statusCode: 400, message: 'Doctor not found or inactive' })
  }

  const conflict = await findDoctorConflict({
    doctorId,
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
    data: { doctorId },
  })

  const dateLabel = formatBookingDateLabel(booking.date)
  const timeLabel = `${booking.startTime} – ${booking.endTime}`
  const service = booking.sessionType === 'IN_CLINIC' ? 'In-Clinic Session' : booking.service

  try {
    await sendEmail({
      to: booking.user.email,
      subject: 'Your session doctor has changed — Tawasul Academy',
      html: bookingConfirmationTemplate(booking.user.name, doctor.user.name, dateLabel, timeLabel, service),
    })
  } catch (error) {
    console.error('[admin] Reassignment email to patient failed:', error)
  }

  try {
    await sendEmail({
      to: doctor.user.email,
      subject: 'New session assigned — Tawasul Academy',
      html: bookingConfirmationTemplate(booking.user.name, doctor.user.name, dateLabel, timeLabel, service),
    })
  } catch (error) {
    console.error('[admin] Reassignment email to doctor failed:', error)
  }

  return {
    booking: {
      id: updated.id,
      doctorId: updated.doctorId,
      doctorName: doctor.user.name,
      status: updated.status,
    },
  }
})
