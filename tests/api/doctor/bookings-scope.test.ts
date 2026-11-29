import { describe, expect, it } from 'vitest'
import listHandler from '~/modules/doctor/server/api/doctor/bookings.get'
import detailHandler from '~/modules/doctor/server/api/doctor/bookings/[id].get'
import { createApiEvent } from '../helpers'
import { createPatient, createBookedFixture, deletePatientBookingFixture } from '../patient/helpers'

function dateWindow(): { start: string; end: string } {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), 1)
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return { start: iso(start), end: iso(end) }
}

describe('doctor booking APIs are scoped to the signed-in doctor', () => {
  it('lists only the authenticated doctor’s appointments and exposes location type', async () => {
    const patient = await createPatient({ email: `doc-scope-list-${Date.now()}@test.com` })
    const mine = await createBookedFixture(patient, {
      status: 'CONFIRMED',
      sessionType: 'ONLINE',
      date: new Date(new Date().getFullYear(), new Date().getMonth(), 2),
    })
    const other = await createBookedFixture(patient, {
      status: 'CONFIRMED',
      sessionType: 'IN_CLINIC',
      date: new Date(new Date().getFullYear(), new Date().getMonth(), 3),
    })
    const { start, end } = dateWindow()

    try {
      const res = await listHandler(createApiEvent({
        method: 'GET',
        url: `/api/doctor/bookings?start=${start}&end=${end}`,
        context: {
          user: {
            userId: mine.doctor.user.id,
            email: mine.doctor.user.email,
            accountType: 'DOCTOR',
          },
        },
      })) as { bookings: Array<{ id: string; sessionType?: string }> }

      expect(res.bookings.map((b) => b.id)).toEqual([mine.bookingId])
      expect(res.bookings[0]?.sessionType).toBe('ONLINE')
      expect(res.bookings.some((b) => b.id === other.bookingId)).toBe(false)
    } finally {
      await deletePatientBookingFixture(mine, patient)
      await deletePatientBookingFixture(other, patient)
    }
  })

  it('denies reading another doctor’s appointment and omits payment data', async () => {
    const patient = await createPatient({ email: `doc-scope-detail-${Date.now()}@test.com` })
    const mine = await createBookedFixture(patient, { status: 'CONFIRMED', sessionType: 'ONLINE' })
    const other = await createBookedFixture(patient, { status: 'CONFIRMED', sessionType: 'IN_CLINIC' })
    const auth = { userId: mine.doctor.user.id, email: mine.doctor.user.email, accountType: 'DOCTOR' }

    try {
      await expect(detailHandler(createApiEvent({
        method: 'GET',
        url: `/api/doctor/bookings/${other.bookingId}`,
        context: { params: { id: other.bookingId }, user: auth },
      }))).rejects.toMatchObject({ statusCode: 403 })

      const detail = await detailHandler(createApiEvent({
        method: 'GET',
        url: `/api/doctor/bookings/${mine.bookingId}`,
        context: { params: { id: mine.bookingId }, user: auth },
      })) as Record<string, unknown>
      expect(detail.sessionType).toBe('ONLINE')
      expect(detail).not.toHaveProperty('paymentStatus')
      expect(detail).not.toHaveProperty('payment')
    } finally {
      await deletePatientBookingFixture(mine, patient)
      await deletePatientBookingFixture(other, patient)
    }
  })

  it('denies non-doctor accounts on the doctor booking APIs', async () => {
    const adminContext = { user: { userId: 'admin-1', email: 'admin@test.com', accountType: 'ADMIN' } }
    await expect(listHandler(createApiEvent({ method: 'GET', url: '/api/doctor/bookings', context: adminContext })))
      .rejects.toMatchObject({ statusCode: 403 })
    await expect(detailHandler(createApiEvent({
      method: 'GET', url: '/api/doctor/bookings/x', context: { ...adminContext, params: { id: 'x' } },
    }))).rejects.toMatchObject({ statusCode: 403 })
  })
})
