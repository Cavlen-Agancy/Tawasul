import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ settings: null as Record<string, unknown> | null }))

vi.mock('~/server/utils/prisma', () => ({
  prisma: {
    settings: { findUnique: vi.fn(async () => state.settings) },
  },
}))

vi.mock('~/server/utils/runtime', () => ({
  getServerRuntimeConfig: () => ({
    paymentGateway: 'paymob',
    paymobApiKey: 'env-key',
    paymobIntegrationId: 'env-integration',
    paymobHmacSecret: 'env-hmac',
  }),
}))

import { getActivePaymentConfig, getPaymentGatewayStatus, isSupportedProvider } from '~/server/utils/payment-config'
import { paymentGatewayPatchSchema } from '~/server/utils/validation'

const complete = {
  paymentGateway: 'stripe',
  paymentGatewayMode: 'TEST',
  paymentGatewayKey: 'sk_test_unit_1234567890',
  paymentGatewaySecret: 'whsec_unit_1234567890',
  paymentIntegrationId: '',
  paymentConfigVersion: 3,
}

beforeEach(() => {
  state.settings = { ...complete }
  process.env.PAYMENT_GATEWAY = 'paymob'
})

describe('payment gateway configuration source of truth', () => {
  it('uses complete persisted admin configuration as authoritative', async () => {
    const config = await getActivePaymentConfig()
    expect(config.source).toBe('database')
    expect(config.provider).toBe('stripe')
    expect(config.mode).toBe('TEST')
    expect(config.version).toBe(3)
  })

  it('falls back to environment only when persisted config is incomplete', async () => {
    state.settings = { ...complete, paymentGatewaySecret: '' }
    const config = await getActivePaymentConfig()
    expect(config.source).toBe('environment')
    expect(config.provider).toBe('paymob')
  })

  it('admin status exposes flags but no secret values', async () => {
    const status = await getPaymentGatewayStatus()
    expect(status).not.toHaveProperty('apiKey')
    expect(status).not.toHaveProperty('verifySecret')
    expect(status.apiKeyConfigured).toBe(true)
    expect(status.source).toBe('database')
  })

  it('rejects unsupported providers and strict schema extras', () => {
    expect(isSupportedProvider('paypal')).toBe(false)
    expect(paymentGatewayPatchSchema.safeParse({ provider: 'paypal' }).success).toBe(false)
    expect(paymentGatewayPatchSchema.safeParse({ mode: 'LIVE', unexpected: true }).success).toBe(false)
    expect(paymentGatewayPatchSchema.safeParse({ provider: 'stripe', mode: 'TEST' }).success).toBe(true)
  })
})
