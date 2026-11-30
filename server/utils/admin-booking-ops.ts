import { prisma } from '~/server/utils/prisma'
import { timeToMinutes } from '~/server/utils/availability'

export interface DoctorConflict {
  id: string
  patientName: string
  startTime: string
  endTime: string
  status: string
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && aEnd > bStart
}

/**
 * Finds another active booking that already occupies this doctor's window.
 *
 * CONFIRMED bookings always block. PENDING bookings block while their payment
 * hold is still active, which is the same rule the patient-facing availability
 * uses, so an admin move can never double-book a doctor.
 */
export async function findDoctorConflict(input: {
  doctorId: string
  date: Date
  startTime: string
  endTime: string
  excludeBookingId?: string
}): Promise<DoctorConflict | null> {
  const now = new Date()

  const rows = await prisma.booking.findMany({
    where: {
      doctorId: input.doctorId,
      date: input.date,
      ...(input.excludeBookingId ? { id: { not: input.excludeBookingId } } : {}),
      OR: [
        { status: 'CONFIRMED' },
        {
          status: 'PENDING',
          OR: [{ holdExpiresAt: null }, { holdExpiresAt: { gt: now } }],
        },
      ],
    },
    select: {
      id: true,
      startTime: true,
      endTime: true,
      status: true,
      user: { select: { name: true } },
    },
  })

  const targetStart = timeToMinutes(input.startTime)
  const targetEnd = timeToMinutes(input.endTime)

  const hit = rows.find((b) =>
    overlaps(targetStart, targetEnd, timeToMinutes(b.startTime), timeToMinutes(b.endTime)),
  )
  if (!hit) return null

  return {
    id: hit.id,
    patientName: hit.user.name,
    startTime: hit.startTime,
    endTime: hit.endTime,
    status: hit.status,
  }
}
