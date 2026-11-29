import { getServerRuntimeConfig } from '~/server/utils/runtime'
import { getActivePaymentConfig } from '~/server/utils/payment-config'

export interface PaymentSession {
  paymentUrl?: string
  clientSecret?: string
}

const PLACEHOLDER_MARKERS = ['your_', 'sk_test_xxxxxxxx', 'pk_test_xxxxxxxx', 'whsec_xxxxxxxx', 'x_']

function isConfiguredKey(value: string | undefined | null): boolean {
  if (!value) return false
  for (const marker of PLACEHOLDER_MARKERS) {
    if (value.includes(marker)) return false
  }
  return value.length > 10
}

export async function paymentGatewayConfigured(): Promise<boolean> {
  const active = await getActivePaymentConfig()
  if (active.source === 'database') {
    return isConfiguredKey(active.apiKey)
      && (active.provider !== 'paymob' || isConfiguredKey(active.integrationId))
  }
  const config = getServerRuntimeConfig()
  if (active.provider === 'stripe') {
    return isConfiguredKey(config?.stripeSecretKey ?? process.env.STRIPE_SECRET_KEY)
  }
  return (
    isConfiguredKey(config?.paymobApiKey ?? process.env.PAYMOB_API_KEY) &&
    isConfiguredKey((config?.paymobIntegrationId ?? process.env.PAYMOB_INTEGRATION_ID) as string)
  )
}

/**
 * Initiates a payment session using the authoritative admin-managed config.
 * Environment variables are only a bootstrap fallback when no complete DB
 * configuration exists. Placeholder keys still use the local mock URL.
 */
export async function createPaymentSession(input: {
  bookingId: string
  amount: number
  currency: string
}): Promise<PaymentSession> {
  const active = await getActivePaymentConfig()
  const config = getServerRuntimeConfig()
  if (active.source === 'environment' && !config?.paymentGateway && !process.env.PAYMENT_GATEWAY) {
    throw createPaymentError('Payment gateway not configured')
  }
  const appUrl = config?.public?.appUrl ?? process.env.APP_URL ?? 'http://localhost:3000'
  const mockUrl = `/api/payment/dev/complete?bookingId=${encodeURIComponent(input.bookingId)}`

  // Explicit DB mode must agree with the credential type; never infer mode
  // from the key prefix alone.
  if (active.source === 'database' && active.provider === 'stripe') {
    const expected = active.mode === 'LIVE' ? 'sk_live_' : 'sk_test_'
    if (!active.apiKey.startsWith(expected)) {
      throw createPaymentError('Stripe credentials do not match the configured mode')
    }
  }

  if (active.provider === 'stripe') {
    if (!isConfiguredKey(active.apiKey)) return { paymentUrl: mockUrl }
    return createStripeSession(input, active.apiKey, appUrl)
  }

  if (!isConfiguredKey(active.apiKey) || !isConfiguredKey(active.integrationId)) {
    return { paymentUrl: mockUrl }
  }
  return createPaymobSession(input, active.apiKey, active.integrationId, appUrl)
}

async function createStripeSession(input: { bookingId: string; amount: number; currency: string }, secretKey: string, appUrl: string): Promise<PaymentSession> {
  const { default: Stripe } = await import('stripe')
  const stripe = new Stripe(secretKey)
  const amountCents = Math.round(input.amount * 100)
  // Hosted Checkout only: the patient is redirected to Stripe's session URL.
  // Embedded Checkout (clientSecret) is deliberately not used.
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    payment_method_types: ['card'],
    line_items: [
      {
        price_data: {
          currency: input.currency.toLowerCase(),
          product_data: { name: 'Tawasul Academy Session' },
          unit_amount: amountCents,
        },
        quantity: 1,
      },
    ],
    metadata: { bookingId: input.bookingId },
    success_url: `${appUrl}/booking/success?bookingId=${encodeURIComponent(input.bookingId)}`,
    cancel_url: `${appUrl}/booking/failed?bookingId=${encodeURIComponent(input.bookingId)}`,
  })
  const paymentUrl = (session as { url?: string | null }).url
  if (!paymentUrl) {
    throw createPaymentError('Stripe Checkout URL unavailable')
  }
  return { paymentUrl }
}

async function createPaymobSession(
  input: { bookingId: string; amount: number; currency: string },
  apiKey: string,
  integrationId: string,
  appUrl: string,
): Promise<PaymentSession> {
  const amountCents = Math.round(input.amount * 100)
  const authRes = await fetch('https://accept.paymob.com/api/auth/tokens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: apiKey }),
  })
  if (!authRes.ok) {
    throw createPaymentError('Payment gateway error')
  }
  const auth = (await authRes.json()) as { token?: string }
  if (!auth.token) {
    throw createPaymentError('Payment gateway error')
  }

  const orderRes = await fetch('https://accept.paymob.com/api/ecommerce/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      auth_token: auth.token,
      delivery_needed: 'false',
      amount_cents: amountCents,
      currency: input.currency,
      items: [],
    }),
  })
  if (!orderRes.ok) {
    throw createPaymentError('Payment gateway error')
  }
  const order = (await orderRes.json()) as { id?: string }
  if (!order.id) {
    throw createPaymentError('Payment gateway error')
  }

  const keyRes = await fetch('https://accept.paymob.com/api/acceptance/payment_keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      auth_token: auth.token,
      amount_cents: amountCents,
      expiration: 3600,
      order_id: order.id,
      billing_data: {
        apartment: 'NA',
        email: 'booking@tawasul.com',
        floor: 'NA',
        first_name: 'Tawasul',
        street: 'NA',
        building: 'NA',
        phone_number: '+200000000000',
        shipping_method: 'PKT',
        postal_code: '00000',
        city: 'Cairo',
        country: 'EG',
        last_name: 'Academy',
        state: 'Cairo',
      },
      currency: input.currency,
      integration_id: Number(integrationId),
      lock_order_when_paid: 'true',
    }),
  })
  if (!keyRes.ok) {
    throw createPaymentError('Payment gateway error')
  }
  const key = (await keyRes.json()) as { token?: string }
  if (!key.token) {
    throw createPaymentError('Payment gateway error')
  }

  return {
    paymentUrl: `https://accept.paymob.com/api/acceptance/iframes/${integrationId}?payment_token=${key.token}`,
  }
}

export function createPaymentError(message: string): Error {
  const err = new Error(message) as Error & { statusCode?: number }
  err.statusCode = 500
  return err
}
