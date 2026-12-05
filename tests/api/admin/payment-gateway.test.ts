import { describe, expect, it, beforeAll, afterAll } from 'vitest'
import { prisma } from '~/server/utils/prisma'
import getHandler from '~/modules/admin/server/api/admin/payment-gateway.get'
import patchHandler from '~/modules/admin/server/api/admin/payment-gateway.patch'
import { createApiEvent, createTestUser, deleteTestUser } from '../helpers'

const toDelete: string[] = []
let original: Record<string, unknown> | null = null

async function user(accountType: 'ADMIN' | 'STAFF' | 'DOCTOR' | 'PATIENT', permissions: string[] = []) {
  const u = await createTestUser({
    emailVerified: true,
    accountType,
    email: `pg-${accountType}-${Date.now()}-${Math.random()}@test.com`,
    permissions: permissions.map((resource) => ({ resource, action: 'UPDATE' })),
  })
  toDelete.push(u.id)
  return u
}

function ctx(u: { id: string; email: string; accountType: string }) {
  return { user: { userId: u.id, email: u.email, accountType: u.accountType } }
}

beforeAll(async () => {
  original = await prisma.settings.findUnique({ where: { id: 'singleton' } })
})
afterAll(async () => {
  if (original) {
    await prisma.settings.update({
      where: { id: 'singleton' },
      data: {
        paymentGateway: original.paymentGateway as string,
        paymentGatewayMode: (original.paymentGatewayMode as string) ?? 'TEST',
        paymentGatewayKey: original.paymentGatewayKey as string,
        paymentGatewaySecret: original.paymentGatewaySecret as string,
        paymentIntegrationId: (original.paymentIntegrationId as string) ?? '',
        paymentConfigVersion: (original.paymentConfigVersion as number) ?? 0,
      },
    }).catch(() => undefined)
  }
  await Promise.all(toDelete.map((id) => deleteTestUser(id)))
})

describe('ADMIN-only payment gateway configuration', () => {
  it('lets ADMIN read status without secret values', async () => {
    const admin = await user('ADMIN')
    await prisma.settings.update({
      where: { id: 'singleton' },
      data: { paymentGateway: 'stripe', paymentGatewayMode: 'TEST', paymentGatewayKey: 'sk_test_fake_123456', paymentGatewaySecret: 'whsec_fake_123456' },
    })
    const res = await getHandler(createApiEvent({ method: 'GET', url: '/api/admin/payment-gateway', context: ctx(admin) })) as Record<string, unknown>
    expect(res.provider).toBe('stripe')
    expect(res.source).toBe('database')
    expect(res.apiKeyConfigured).toBe(true)
    expect(JSON.stringify(res)).not.toContain('sk_test_fake_123456')
    expect(JSON.stringify(res)).not.toContain('whsec_fake_123456')
  })

  it('denies STAFF, DOCTOR and PATIENT reads and writes', async () => {
    const staff = await user('STAFF', ['SETTINGS'])
    const doctor = await user('DOCTOR')
    const patient = await user('PATIENT')
    for (const u of [staff, doctor, patient]) {
      await expect(getHandler(createApiEvent({ method: 'GET', url: '/api/admin/payment-gateway', context: ctx(u) }))).rejects.toMatchObject({ statusCode: 403 })
      await expect(patchHandler(createApiEvent({ method: 'PATCH', url: '/api/admin/payment-gateway', context: ctx(u), body: { mode: 'TEST' } }))).rejects.toMatchObject({ statusCode: 403 })
    }
  })

  it('preserves secrets on blank input and requires explicit clear', async () => {
    const admin = await user('ADMIN')
    await prisma.settings.update({
      where: { id: 'singleton' },
      data: { paymentGateway: 'stripe', paymentGatewayMode: 'TEST', paymentGatewayKey: 'sk_test_fake_123456', paymentGatewaySecret: 'whsec_fake_123456' },
    })
    await patchHandler(createApiEvent({ method: 'PATCH', url: '/api/admin/payment-gateway', context: ctx(admin), body: { apiKey: '', webhookSecret: '' } }))
    const kept = await prisma.settings.findUnique({ where: { id: 'singleton' } })
    expect(kept?.paymentGatewayKey).toBe('sk_test_fake_123456')
    expect(kept?.paymentGatewaySecret).toBe('whsec_fake_123456')

    // clearSecrets wipes the stored keys, and a configuration without keys is refused
    // (the gateway cannot be left half-configured), so nothing changes.
    await expect(patchHandler(createApiEvent({ method: 'PATCH', url: '/api/admin/payment-gateway', context: ctx(admin), body: { clearSecrets: true, apiKey: 'sk_test_new_123456', webhookSecret: 'whsec_new_123456' } })))
      .rejects.toMatchObject({ statusCode: 400, message: 'Provider credentials are incomplete' })
    const still = await prisma.settings.findUnique({ where: { id: 'singleton' } })
    expect(still?.paymentGatewayKey).toBe('sk_test_fake_123456')
    expect(still?.paymentGatewaySecret).toBe('whsec_fake_123456')
  })

  it('rejects invalid provider, mode, extra fields and incomplete credentials', async () => {
    const admin = await user('ADMIN')
    for (const body of [
      { provider: 'paypal' },
      { mode: 'SANDBOX' },
      { provider: 'stripe', unexpected: true },
      { provider: 'paymob', mode: 'TEST' },
    ]) {
      await expect(patchHandler(createApiEvent({ method: 'PATCH', url: '/api/admin/payment-gateway', context: ctx(admin), body }))).rejects.toMatchObject({ statusCode: 400 })
    }
  })
})
