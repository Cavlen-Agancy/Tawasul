import { describe, expect, it, afterAll } from 'vitest'
import { prisma } from '~/server/utils/prisma'
import { generateJWT } from '~/server/utils/auth'
import deleteHandler from '~/modules/admin/server/api/admin/patients/[id].delete'
import listHandler from '~/modules/admin/server/api/admin/patients/index.get'
import loginHandler from '~/modules/auth/server/api/auth/login.post'
import authMiddleware from '~/server/middleware/auth'
import { createApiEvent, expectApiError, createTestUser, deleteTestUser } from '../helpers'
import { deleteTestBooking } from '../booking/helpers'

const toDeleteUsers: string[] = []
const toDeleteBookings: string[] = []

function ctxFor(userId: string, accountType: 'ADMIN' | 'STAFF' | 'PATIENT') {
  return { params: { id: '' }, user: { userId, email: `${accountType.toLowerCase()}@test.com`, accountType } }
}

async function staff(perms: Array<{ resource: string; action: string }>) {
  const user = await createTestUser({
    emailVerified: true,
    accountType: 'STAFF',
    email: `pd-staff-${Date.now()}-${Math.random()}@test.com`,
    permissions: perms as never,
  })
  toDeleteUsers.push(user.id)
  return user.id
}

async function admin() {
  const user = await createTestUser({
    emailVerified: true,
    accountType: 'ADMIN',
    email: `pd-admin-${Date.now()}-${Math.random()}@test.com`,
  })
  toDeleteUsers.push(user.id)
  return user.id
}

async function patientWithHistory() {
  const patient = await createTestUser({
    emailVerified: true,
    email: `pd-patient-${Date.now()}-${Math.random()}@test.com`,
  })
  toDeleteUsers.push(patient.id)

  const booking = await prisma.booking.create({
    data: {
      userId: patient.id,
      doctorId: null,
      date: new Date('2031-01-10T00:00:00'),
      startTime: '10:00',
      endTime: '11:00',
      service: 'Online Consultation',
      status: 'CONFIRMED',
    },
  })
  toDeleteBookings.push(booking.id)
  const payment = await prisma.payment.create({
    data: { bookingId: booking.id, amount: 450, currency: 'EGP', status: 'SUCCESS' },
  })
  return { patient, bookingId: booking.id, paymentId: payment.id }
}

function deleteEvent(userId: string, accountType: 'ADMIN' | 'STAFF' | 'PATIENT', patientId: string) {
  return createApiEvent({
    method: 'DELETE',
    url: `/api/admin/patients/${patientId}`,
    context: { ...ctxFor(userId, accountType), params: { id: patientId } },
  })
}

afterAll(async () => {
  await Promise.all(toDeleteBookings.map((id) => deleteTestBooking(id)))
  await Promise.all(toDeleteUsers.map((id) => deleteTestUser(id)))
})

describe('DELETE /api/admin/patients/:id', () => {
  it('lets an ADMIN delete a patient account and keeps the booking and payment records', async () => {
    const adminId = await admin()
    const { patient, bookingId, paymentId } = await patientWithHistory()

    const res = (await deleteHandler(deleteEvent(adminId, 'ADMIN', patient.id))) as { success: boolean; id: string }
    expect(res.success).toBe(true)
    expect(res.id).toBe(patient.id)

    const after = await prisma.user.findUnique({ where: { id: patient.id } })
    expect(after?.isActive).toBe(false)
    expect(await prisma.booking.findUnique({ where: { id: bookingId } })).not.toBeNull()
    expect(await prisma.payment.findUnique({ where: { id: paymentId } })).not.toBeNull()
  })

  it('lets STAFF holding PATIENTS:DELETE delete a patient', async () => {
    const staffId = await staff([{ resource: 'PATIENTS', action: 'READ' }, { resource: 'PATIENTS', action: 'DELETE' }])
    const { patient } = await patientWithHistory()

    const res = (await deleteHandler(deleteEvent(staffId, 'STAFF', patient.id))) as { success: boolean }
    expect(res.success).toBe(true)
    expect((await prisma.user.findUnique({ where: { id: patient.id } }))?.isActive).toBe(false)
  })

  it('refuses STAFF without PATIENTS:DELETE', async () => {
    const staffId = await staff([{ resource: 'PATIENTS', action: 'READ' }, { resource: 'PATIENTS', action: 'UPDATE' }])
    const { patient } = await patientWithHistory()

    try {
      await deleteHandler(deleteEvent(staffId, 'STAFF', patient.id))
      expect.unreachable('should have thrown')
    } catch (e) {
      expectApiError(e, 403, 'You do not have permission to perform this action')
    }
    expect((await prisma.user.findUnique({ where: { id: patient.id } }))?.isActive).toBe(true)
  })

  it('refuses a patient caller', async () => {
    const { patient } = await patientWithHistory()
    const other = await patientWithHistory()

    try {
      await deleteHandler(deleteEvent(patient.id, 'PATIENT', other.patient.id))
      expect.unreachable('should have thrown')
    } catch (e) {
      expectApiError(e, 403, 'Forbidden')
    }
  })

  it('returns 404 for a non-patient account and for unknown ids', async () => {
    const adminId = await admin()
    const doctor = await createTestUser({ accountType: 'DOCTOR', emailVerified: true, email: `pd-doc-${Date.now()}@test.com` })
    toDeleteUsers.push(doctor.id)

    try {
      await deleteHandler(deleteEvent(adminId, 'ADMIN', doctor.id))
      expect.unreachable('should have thrown')
    } catch (e) {
      expectApiError(e, 404, 'Patient not found')
    }

    try {
      await deleteHandler(deleteEvent(adminId, 'ADMIN', 'does-not-exist'))
      expect.unreachable('should have thrown')
    } catch (e) {
      expectApiError(e, 404, 'Patient not found')
    }
  })

  it('returns 404 on a second delete', async () => {
    const adminId = await admin()
    const { patient } = await patientWithHistory()

    await deleteHandler(deleteEvent(adminId, 'ADMIN', patient.id))
    try {
      await deleteHandler(deleteEvent(adminId, 'ADMIN', patient.id))
      expect.unreachable('should have thrown')
    } catch (e) {
      expectApiError(e, 404, 'Patient not found')
    }
  })

  it('hides the deleted patient from the admin list', async () => {
    const staffId = await staff([{ resource: 'PATIENTS', action: 'READ' }])
    const adminId = await admin()
    const { patient } = await patientWithHistory()

    await deleteHandler(deleteEvent(adminId, 'ADMIN', patient.id))

    const list = (await listHandler(
      createApiEvent({ method: 'GET', url: '/api/admin/patients', context: ctxFor(staffId, 'STAFF') }),
    )) as { patients: Array<{ id: string }> }
    expect(list.patients.find((p) => p.id === patient.id)).toBeUndefined()
  })

  it('blocks login for the deleted patient', async () => {
    const adminId = await admin()
    const { patient } = await patientWithHistory()

    await deleteHandler(deleteEvent(adminId, 'ADMIN', patient.id))

    try {
      await loginHandler(
        createApiEvent({
          method: 'POST',
          url: '/api/auth/login',
          body: { email: patient.email, password: 'CorrectPass123!' },
        }),
      )
      expect.unreachable('should have thrown')
    } catch (e) {
      expectApiError(e, 403, 'Your account has been deactivated')
    }
  })
})

describe('auth middleware account check', () => {
  it('drops the session of a deleted patient on the next request', async () => {
    const adminId = await admin()
    const { patient } = await patientWithHistory()
    const token = generateJWT({ userId: patient.id, email: patient.email, accountType: 'PATIENT' })

    const before = createApiEvent({ method: 'GET', url: '/api/patient/appointments', cookies: { auth_token: token } })
    await authMiddleware(before)
    expect((before.context.user as { userId: string }).userId).toBe(patient.id)

    await deleteHandler(deleteEvent(adminId, 'ADMIN', patient.id))

    const after = createApiEvent({ method: 'GET', url: '/api/patient/appointments', cookies: { auth_token: token } })
    await authMiddleware(after)
    expect(after.context.user).toBeNull()
  })

  it('keeps an active user signed in', async () => {
    const user = await createTestUser({ emailVerified: true, email: `pd-active-${Date.now()}@test.com` })
    toDeleteUsers.push(user.id)
    const token = generateJWT({ userId: user.id, email: user.email, accountType: 'PATIENT' })

    const event = createApiEvent({ method: 'GET', url: '/api/patient/appointments', cookies: { auth_token: token } })
    await authMiddleware(event)
    expect((event.context.user as { userId: string }).userId).toBe(user.id)
  })
})
