import { describe, expect, it, vi } from 'vitest'
import handler from '~/server/api/public/doctors.get'
import { createApiEvent } from '../helpers'

vi.mock('~/server/utils/prisma', () => ({
  prisma: {
    doctor: {
      count: vi.fn(async () => 1),
      findMany: vi.fn(async () => [{
        id: 'doctor-1',
        slug: 'qa-doctor',
        bio: null,
        specializations: [],
        consultationPriceCents: 0,
        currency: 'EGP',
        sessionDuration: 60,
        user: { name: 'QA Doctor', photo: '/doctors/qa-doctor.jpg' },
      }]),
    },
    settings: { findUnique: vi.fn(async () => ({ sessionPricePerHour: 0 })) },
  },
}))

describe('public doctor API photo exposure', () => {
  it('includes the safe public photo URL in both response aliases', async () => {
    const result = await handler(createApiEvent({ method: 'GET', url: '/api/public/doctors?page=1&pageSize=12' })) as {
      items: Array<{ photo: string | null }>
      doctors: Array<{ photo: string | null }>
    }
    expect(result.items[0]?.photo).toBe('/doctors/qa-doctor.jpg')
    expect(result.doctors[0]?.photo).toBe('/doctors/qa-doctor.jpg')
  })
})
