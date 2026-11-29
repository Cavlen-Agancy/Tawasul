import { describe, expect, it } from 'vitest'
import handler from '~/server/api/public/doctors/directory.get'
import { createApiEvent } from '../helpers'

describe('GET /api/public/doctors/directory', () => {
  it('exposes only public-safe doctor fields', async () => {
    const res = await handler(createApiEvent({ method: 'GET', url: '/api/public/doctors/directory' })) as {
      doctors: Array<Record<string, unknown>>
    }
    for (const doctor of res.doctors) {
      expect(Object.keys(doctor).sort()).toEqual([
        'bio', 'consultationPriceCents', 'currency', 'effectivePriceCents', 'id', 'name', 'photo', 'sessionDuration', 'slug', 'specializations',
      ])
      expect(doctor).not.toHaveProperty('email')
      expect(doctor).not.toHaveProperty('userId')
      expect(doctor).not.toHaveProperty('isActive')
    }
  })
})
