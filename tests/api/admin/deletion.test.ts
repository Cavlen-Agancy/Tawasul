import { describe, expect, it, afterAll } from 'vitest'
import { prisma } from '~/server/utils/prisma'
import deletionRequestPost from '~/modules/patient/server/api/patient/profile/deletion-request.post'
import patientDelete from '~/modules/admin/server/api/admin/patients/[id].delete'
import loginHandler from '~/modules/auth/server/api/auth/login.post'
import { createApiEvent, createTestUser, deleteTestUser } from '../helpers'

const toDeleteUsers: string[] = []
const toDeleteBookings: string[] = []

const ctx = (u: { id: string; email: string }, type: string) => ({ user: { userId: u.id, email: u.email, accountType: type } })

async function admin() {
  const u = await createTestUser({ emailVerified: true, accountType: 'ADMIN', email: `del-admin-${Date.now()}-${Math.random()}@test.com` })
  toDeleteUsers.push(u.id)
  return u
}

async function patient() {
  const u = await createTestUser({ emailVerified: true, email: `del-p-${Date.now()}-${Math.random()}@test.com`, password: 'CorrectPass123!' })
  toDeleteUsers.push(u.id)
  return u
}

afterAll(async () => {
  await Promise.all(toDeleteBookings.map((id) => prisma.booking.delete({ where: { id } }).catch(() => 0)))
  await Promise.all(toDeleteUsers.map((id) => deleteTestUser(id)))
})

describe('item 12: patient-requested, admin-approved deletion', () => {
  it('patient requests deletion, admin approves: personal data erased, bookings and notes kept, login blocked, email freed', async () => {
    const p = await patient()
    const a = await admin()
    const originalEmail = p.email

    const booking = await prisma.booking.create({
      data: {
        userId: p.id,
        doctorId: null,
        date: new Date('2030-10-10T12:00:00'),
        startTime: '12:00',
        endTime: '13:00',
        service: 'Individual session',
        status: 'CONFIRMED',
      },
    })
    toDeleteBookings.push(booking.id)

    // 1. Patient asks for deletion.
    const req = (await deletionRequestPost(createApiEvent({ method: 'POST', url: '/d', context: ctx(p, 'PATIENT') }))) as {
      success: boolean
      alreadyRequested: boolean
    }
    expect(req.success).toBe(true)
    expect(req.alreadyRequested).toBe(false)
    const afterReq = await prisma.user.findUnique({ where: { id: p.id } })
    expect(afterReq?.deletionRequestedAt).toBeTruthy()
    expect(afterReq?.anonymizedAt).toBeNull()
    expect(afterReq?.name).toBe(p.name) // nothing erased before approval

    // Idempotent while pending.
    const again = (await deletionRequestPost(createApiEvent({ method: 'POST', url: '/d', context: ctx(p, 'PATIENT') }))) as {
      alreadyRequested: boolean
    }
    expect(again.alreadyRequested).toBe(true)

    // 2. Admin approves.
    const res = (await patientDelete(
      createApiEvent({ method: 'DELETE', url: '/x', context: { params: { id: p.id }, ...ctx(a, 'ADMIN') } }),
    )) as { success: boolean; anonymized: boolean }
    expect(res.success).toBe(true)
    expect(res.anonymized).toBe(true)

    const erased = await prisma.user.findUnique({ where: { id: p.id } })
    expect(erased?.isActive).toBe(false)
    expect(erased?.anonymizedAt).toBeTruthy()
    expect(erased?.name).toBe('Deleted patient')
    expect(erased?.email).toBe(`deleted-${p.id}@deleted.invalid`)
    expect(erased?.phone).toBeNull()
    expect(erased?.photo).toBeNull()
    expect(erased?.passwordResetToken).toBeNull()
    expect(erased?.password).not.toBe(p.password)

    // 3. Bookings stay as the medical record.
    const keptBooking = await prisma.booking.findUnique({ where: { id: booking.id } })
    expect(keptBooking?.userId).toBe(p.id)

    // 4. Login is blocked, and the original email is free to register again.
    await expect(
      loginHandler(createApiEvent({ method: 'POST', url: '/l', body: { email: originalEmail, password: 'CorrectPass123!' } })),
    ).rejects.toMatchObject({ statusCode: 401 })
    await expect(
      loginHandler(createApiEvent({ method: 'POST', url: '/l', body: { email: erased!.email, password: 'CorrectPass123!' } })),
    ).rejects.toMatchObject({ statusCode: 401 })
    const reused = await createTestUser({ emailVerified: true, email: originalEmail })
    toDeleteUsers.push(reused.id)

    // 5. Audit trail has both steps.
    const requestRow = await prisma.auditLog.findFirst({ where: { action: 'PATIENT_DELETION_REQUEST', targetUserId: p.id } })
    expect(requestRow?.actorId).toBe(p.id)
    const anonymizeRow = await prisma.auditLog.findFirst({ where: { action: 'PATIENT_ANONYMIZE', targetUserId: p.id } })
    expect(anonymizeRow?.actorId).toBe(a.id)

    // 6. A second delete returns 404.
    await expect(
      patientDelete(createApiEvent({ method: 'DELETE', url: '/x', context: { params: { id: p.id }, ...ctx(a, 'ADMIN') } })),
    ).rejects.toMatchObject({ statusCode: 404 })
  })

  it('without a patient request, delete only deactivates and keeps personal data', async () => {
    const p = await patient()
    const a = await admin()

    const res = (await patientDelete(
      createApiEvent({ method: 'DELETE', url: '/x', context: { params: { id: p.id }, ...ctx(a, 'ADMIN') } }),
    )) as { success: boolean; anonymized: boolean }
    expect(res.success).toBe(true)
    expect(res.anonymized).toBe(false)

    const after = await prisma.user.findUnique({ where: { id: p.id } })
    expect(after?.isActive).toBe(false)
    expect(after?.anonymizedAt).toBeNull()
    expect(after?.name).toBe(p.name)
    expect(after?.email).toBe(p.email)
  })
})
