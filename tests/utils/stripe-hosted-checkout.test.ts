import { beforeEach, describe, expect, it, vi } from 'vitest'

const { createSession, db } = vi.hoisted(() => ({ createSession: vi.fn(), db: { settings: null as Record<string, unknown> | null } }))

vi.mock('~/server/utils/prisma', () => ({
  prisma: {
    settings: {
      findUnique: vi.fn(async () => db.settings ?? {
        paymentGateway: 'stripe',
        paymentGatewayMode: 'TEST',
        paymentGatewayKey: 'sk_test_mock_only_1234567890',
        paymentGatewaySecret: 'whsec_mock_1234567890',
        paymentIntegrationId: '',
        paymentConfigVersion: 1,
      }),
    },
  },
}))

vi.mock('stripe', () => ({
  default: class {
    checkout = { sessions: { create: createSession } }
  },
}))

vi.mock('~/server/utils/runtime', () => ({
  getServerRuntimeConfig: () => ({
    paymentGateway: 'stripe',
    stripeSecretKey: 'sk_test_mock_only_1234567890',
    public: { appUrl: 'http://localhost:3000' },
  }),
}))

import { createPaymentSession } from '~/server/utils/payment'

describe('Stripe Hosted Checkout (test-mode config)', () => {
  beforeEach(() => {
    db.settings = null
    createSession.mockReset()
    createSession.mockResolvedValue({ id: 'cs_test_1', url: 'https://checkout.stripe.test/c/pay/cs_test_1' })
  })

  it('returns a hosted checkout URL and never a clientSecret', async () => {
    const result = await createPaymentSession({ bookingId: 'booking-1', amount: 250, currency: 'EGP' })

    expect(result.paymentUrl).toContain('checkout.stripe.test')
    expect(result).not.toHaveProperty('clientSecret')
    expect(createSession).toHaveBeenCalledWith(expect.objectContaining({
      mode: 'payment',
      metadata: { bookingId: 'booking-1' },
      success_url: expect.stringContaining('/booking/success?bookingId=booking-1'),
      cancel_url: expect.stringContaining('/booking/failed?bookingId=booking-1'),
      line_items: [expect.objectContaining({
        price_data: expect.objectContaining({ unit_amount: 25000 }),
      })],
    }))
  })

  it('fails closed when Stripe returns no hosted URL', async () => {
    createSession.mockResolvedValue({ id: 'cs_test_2' })
    await expect(createPaymentSession({ bookingId: 'booking-2', amount: 100, currency: 'EGP' }))
      .rejects.toThrow('Stripe Checkout URL unavailable')
  })
  it('rejects a mode/credential mismatch before creating a session', async () => {
    db.settings = {
      paymentGateway: 'stripe',
      paymentGatewayMode: 'LIVE',
      paymentGatewayKey: 'sk_test_mock_only_1234567890',
      paymentGatewaySecret: 'whsec_mock_1234567890',
      paymentIntegrationId: '',
      paymentConfigVersion: 1,
    }
    await expect(createPaymentSession({ bookingId: 'b3', amount: 100, currency: 'EGP' }))
      .rejects.toThrow('Stripe credentials do not match the configured mode')
    expect(createSession).not.toHaveBeenCalled()
  })

})

  it('rejects a mode/credential mismatch before creating a session', async () => {
    db.settings = {
      paymentGateway: 'stripe',
      paymentGatewayMode: 'LIVE',
      paymentGatewayKey: 'sk_test_mock_only_1234567890',
      paymentGatewaySecret: 'whsec_mock_1234567890',
      paymentIntegrationId: '',
      paymentConfigVersion: 1,
    }
    await expect(createPaymentSession({ bookingId: 'b3', amount: 100, currency: 'EGP' }))
      .rejects.toThrow('Stripe credentials do not match the configured mode')
    expect(createSession).not.toHaveBeenCalled()
  })
