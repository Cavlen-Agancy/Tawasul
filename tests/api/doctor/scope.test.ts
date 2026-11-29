import { describe, expect, it } from 'vitest'
import patientsHandler from '~/server/api/doctor/patients.get'
import patientDetailHandler from '~/server/api/doctor/patients/[userId]/index.get'
import patientNotesHandler from '~/server/api/doctor/patients/[userId]/notes.get'
import sessionNotesHandler from '~/server/api/doctor/patients/[userId]/sessions/[bookingId]/notes.get'
import createNoteHandler from '~/server/api/doctor/patients/[userId]/sessions/[bookingId]/notes.post'
import patchNoteHandler from '~/server/api/doctor/patients/[userId]/sessions/[bookingId]/notes/[noteId].patch'
import deleteNoteHandler from '~/server/api/doctor/patients/[userId]/sessions/[bookingId]/notes/[noteId].delete'
import profileHandler from '~/modules/doctor/server/api/doctor/profile.get'
import profilePatchHandler from '~/modules/doctor/server/api/doctor/profile.patch'
import profilePhotoHandler from '~/modules/doctor/server/api/doctor/profile/photo.post'
import { createApiEvent } from '../helpers'

const doctor = { user: { userId: 'doctor-1', email: 'doctor@test.com', accountType: 'DOCTOR' } }
const admin = { user: { userId: 'admin-1', email: 'admin@test.com', accountType: 'ADMIN' } }
const patient = { user: { userId: 'patient-1', email: 'patient@test.com', accountType: 'PATIENT' } }

type GuardedHandler = (event: ReturnType<typeof createApiEvent>) => Promise<unknown>

const guarded: Array<{
  name: string
  handler: GuardedHandler
  url: string
  context: Record<string, unknown>
  body?: unknown
}> = [
  { name: 'patient list', handler: patientsHandler, url: '/api/doctor/patients', context: doctor },
  { name: 'patient profile', handler: patientDetailHandler, url: '/api/doctor/patients/user-1', context: { ...doctor, params: { userId: 'user-1' } } },
  { name: 'patient notes', handler: patientNotesHandler, url: '/api/doctor/patients/user-1/notes', context: { ...doctor, params: { userId: 'user-1' } } },
  { name: 'session notes', handler: sessionNotesHandler, url: '/api/doctor/patients/user-1/sessions/booking-1/notes', context: { ...doctor, params: { userId: 'user-1', bookingId: 'booking-1' } } },
  { name: 'create note', handler: createNoteHandler, url: '/api/doctor/patients/user-1/sessions/booking-1/notes', context: { ...doctor, params: { userId: 'user-1', bookingId: 'booking-1' } }, body: { content: 'x' } },
  { name: 'patch note', handler: patchNoteHandler, url: '/api/doctor/patients/user-1/sessions/booking-1/notes/note-1', context: { ...doctor, params: { userId: 'user-1', bookingId: 'booking-1', noteId: 'note-1' } }, body: { content: 'x' } },
  { name: 'delete note', handler: deleteNoteHandler, url: '/api/doctor/patients/user-1/sessions/booking-1/notes/note-1', context: { ...doctor, params: { userId: 'user-1', bookingId: 'booking-1', noteId: 'note-1' } } },
  { name: 'doctor profile', handler: profileHandler, url: '/api/doctor/profile', context: doctor },
  { name: 'doctor profile update', handler: profilePatchHandler, url: '/api/doctor/profile', context: doctor, body: { name: 'x' } },
  { name: 'doctor photo', handler: profilePhotoHandler, url: '/api/doctor/profile/photo', context: doctor },
]

describe('doctor APIs outside calendar/session scope', () => {
  it.each(guarded)('denies DOCTOR: $name', async ({ handler, url, context, body }) => {
    await expect(handler(createApiEvent({ method: 'POST', url, context, body })))
      .rejects.toMatchObject({ statusCode: 403, message: 'Forbidden' })
  })

  it('keeps non-DOCTOR accounts denied by the existing role gate', async () => {
    for (const role of [admin, patient]) {
      await expect(patientsHandler(createApiEvent({ method: 'GET', url: '/api/doctor/patients', context: role })))
        .rejects.toMatchObject({ statusCode: 403 })
      await expect(profileHandler(createApiEvent({ method: 'GET', url: '/api/doctor/profile', context: role })))
        .rejects.toMatchObject({ statusCode: 403 })
    }
  })
})
