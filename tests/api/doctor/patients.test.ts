import { describe, expect, it, afterAll } from 'vitest'
import { prisma } from '~/server/utils/prisma'
import patientsHandler from '~/server/api/doctor/patients.get'
import patientDetailHandler from '~/server/api/doctor/patients/[userId]/index.get'
import patientNotesHandler from '~/server/api/doctor/patients/[userId]/notes.get'
import sessionNotesHandler from '~/server/api/doctor/patients/[userId]/sessions/[bookingId]/notes.get'
import createNoteHandler from '~/server/api/doctor/patients/[userId]/sessions/[bookingId]/notes.post'
import patchNoteHandler from '~/server/api/doctor/patients/[userId]/sessions/[bookingId]/notes/[noteId].patch'
import deleteNoteHandler from '~/server/api/doctor/patients/[userId]/sessions/[bookingId]/notes/[noteId].delete'
import { createApiEvent, expectApiError, createTestUser, deleteTestUser } from '../helpers'
import { deleteTestBooking } from '../booking/helpers'
import { createTestAdminDoctor, deleteTestAdminDoctor } from '../admin/helpers'

const toDeleteUsers: string[] = []
const toDeleteBookings: string[] = []
const toDeleteDoctors: Array<{ user: { id: string }; doctor: { id: string } }> = []

function doctorContext(userId: string) {
  return { user: { userId, email: 'doctor@test.com', accountType: 'DOCTOR' } }
}

function params(params: Record<string, string>, userId: string) {
  return { ...doctorContext(userId), params } as never
}

afterAll(async () => {
  await prisma.doctorNote.deleteMany({}).catch(() => undefined)
  await Promise.all(toDeleteBookings.map((id) => deleteTestBooking(id)))
  await Promise.all(toDeleteDoctors.map((d) => deleteTestAdminDoctor(d.doctor.id, d.user.id)))
  await Promise.all(toDeleteUsers.map((id) => deleteTestUser(id)))
})

async function makeBooking(patientId: string, doctorId: string, status: 'CONFIRMED' | 'PENDING' | 'CANCELLED', date = '2030-08-10T12:00:00Z') {
  const booking = await prisma.booking.create({
    data: {
      userId: patientId,
      doctorId,
      date: new Date(date),
      startTime: '10:00',
      endTime: '11:00',
      service: 'Online Consultation',
      status,
    },
  })
  toDeleteBookings.push(booking.id)
  return booking
}

describe('GET /api/doctor/patients', () => {
  it('returns 401 without auth', async () => {
    try {
      await patientsHandler(createApiEvent({ method: 'GET', url: '/api/doctor/patients', context: {} }))
      expect.unreachable('should have thrown')
    } catch (e) {
      expectApiError(e, 401, 'Unauthorized')
    }
  })

  it('returns 403 for a PATIENT role', async () => {
    const patient = await createTestUser({ emailVerified: true, email: `pt-role-${Date.now()}@test.com` })
    toDeleteUsers.push(patient.id)
    try {
      await patientsHandler(createApiEvent({
        method: 'GET',
        url: '/api/doctor/patients',
        context: { user: { userId: patient.id, email: patient.email, accountType: 'PATIENT' } },
      }))
      expect.unreachable('should have thrown')
    } catch (e) {
      expectApiError(e, 403, 'Forbidden')
    }
  })

})

describe('GET /api/doctor/patients/:userId', () => {
  it('returns 403 when no CONFIRMED booking links doctor and patient', async () => {
    const mine = await createTestAdminDoctor()
    toDeleteDoctors.push(mine)
    const stranger = await createTestUser({ emailVerified: true, email: `pt-str-${Date.now()}@test.com` })
    toDeleteUsers.push(stranger.id)
    try {
      await patientDetailHandler(createApiEvent({
        method: 'GET',
        url: `/api/doctor/patients/${stranger.id}`,
        context: params({ userId: stranger.id }, mine.user.id),
      }) as never)
      expect.unreachable('should have thrown')
    } catch (e) {
      expectApiError(e, 403, 'Forbidden')
    }
  })

})


