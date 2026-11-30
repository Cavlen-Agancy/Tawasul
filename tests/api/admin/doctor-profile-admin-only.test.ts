import { describe, expect, it, afterAll } from 'vitest'
import { prisma } from '~/server/utils/prisma'
import postHandler from '~/modules/admin/server/api/admin/doctors/index.post'
import patchHandler from '~/modules/admin/server/api/admin/doctors/[id].patch'
import photoHandler from '~/modules/admin/server/api/admin/doctors/[id]/photo.post'
import { createApiEvent, createTestUser, deleteTestUser } from '../helpers'

const toDelete: string[] = []

async function user(accountType: 'ADMIN' | 'STAFF' | 'DOCTOR' | 'PATIENT') {
  const u = await createTestUser({
    emailVerified: true,
    accountType,
    email: `dpa-${accountType}-${Date.now()}-${Math.random()}@test.com`,
    permissions: accountType === 'STAFF'
      ? [
          { resource: 'DOCTORS', action: 'CREATE' },
          { resource: 'DOCTORS', action: 'UPDATE' },
        ]
      : [],
  })
  toDelete.push(u.id)
  return u
}

function ctx(u: { id: string; email: string; accountType: string }) {
  return { user: { userId: u.id, email: u.email, accountType: u.accountType } }
}

afterAll(async () => {
  await Promise.all(toDelete.map((id) => deleteTestUser(id)))
})

describe('doctor profile management permissions', () => {
  it('allows STAFF with DOCTORS permissions (permission-gated, not ADMIN-only)', async () => {
    const u = await user('STAFF')
    const email = `allowed-${Date.now()}@test.com`
    const created = await postHandler(createApiEvent({
      method: 'POST', url: '/api/admin/doctors', context: ctx(u),
      body: { name: 'Dr. Allowed', email },
    })) as { id: string; email: string }
    expect(created.email).toBe(email)
    const doctor = await prisma.doctor.findUnique({ where: { id: created.id } })
    if (doctor) toDelete.push(doctor.userId)

    const patched = await patchHandler(createApiEvent({
      method: 'PATCH', url: `/api/admin/doctors/${created.id}`, context: { ...ctx(u), params: { id: created.id } },
      body: { sessionDuration: 60 },
    })) as { id: string; sessionDuration: number }
    expect(patched.sessionDuration).toBe(60)
  })

  it('denies DOCTOR and PATIENT', async () => {
    for (const type of ['DOCTOR', 'PATIENT'] as const) {
      const u = await user(type)
      await expect(postHandler(createApiEvent({
        method: 'POST', url: '/api/admin/doctors', context: ctx(u),
        body: { name: 'Dr. Denied', email: `denied-${Date.now()}-${type}@test.com` },
      }))).rejects.toMatchObject({ statusCode: 403 })
      await expect(patchHandler(createApiEvent({
        method: 'PATCH', url: '/api/admin/doctors/x', context: { ...ctx(u), params: { id: 'x' } },
        body: { sessionDuration: 60 },
      }))).rejects.toMatchObject({ statusCode: 403 })
      await expect(photoHandler(createApiEvent({
        method: 'POST', url: '/api/admin/doctors/x/photo', context: { ...ctx(u), params: { id: 'x' } },
      }))).rejects.toMatchObject({ statusCode: 403 })
    }
  })
})
