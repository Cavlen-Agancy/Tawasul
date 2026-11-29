import { describe, expect, it } from 'vitest'
import { adminDoctorCreateWithAccountSchema, adminDoctorPatchSchema } from '~/server/utils/validation'

describe('doctor profile validation', () => {
  it('defaults new doctors to 60 minutes and zero configured price', () => {
    const parsed = adminDoctorCreateWithAccountSchema.parse({ name: 'Dr. Test', email: 't@example.test', password: 'Password123!' })
    expect(parsed.sessionDuration).toBe(60)
    expect(parsed.consultationPriceCents).toBe(0)
    expect(parsed.currency).toBe('EGP')
  })

  it('accepts only supported durations and non-negative integer prices', () => {
    expect(adminDoctorPatchSchema.safeParse({ sessionDuration: 60 }).success).toBe(true)
    expect(adminDoctorPatchSchema.safeParse({ sessionDuration: 90 }).success).toBe(false)
    expect(adminDoctorPatchSchema.safeParse({ consultationPriceCents: -1 }).success).toBe(false)
    expect(adminDoctorPatchSchema.safeParse({ consultationPriceCents: 100.5 }).success).toBe(false)
  })

  it('allows optional biography but caps its length', () => {
    expect(adminDoctorPatchSchema.safeParse({ bio: '' }).success).toBe(true)
    expect(adminDoctorPatchSchema.safeParse({ bio: 'x'.repeat(2001) }).success).toBe(false)
  })
})
