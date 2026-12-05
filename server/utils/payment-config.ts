import { prisma } from './prisma'
import { getServerRuntimeConfig } from './runtime'
import { decryptSecret } from './secret-box'

export type PaymentProvider = 'paymob' | 'stripe'
export type PaymentMode = 'TEST' | 'LIVE'
export type PaymentConfigSource = 'database' | 'environment'

export interface ActivePaymentConfig {
  provider: PaymentProvider
  mode: PaymentMode
  apiKey: string
  integrationId: string
  verifySecret: string
  source: PaymentConfigSource
  version: number
}

export function isSupportedProvider(value: unknown): value is PaymentProvider {
  return value === 'paymob' || value === 'stripe'
}

export function isPaymentMode(value: unknown): value is PaymentMode {
  return value === 'TEST' || value === 'LIVE'
}

interface DbShape {
  paymentGateway: string
  paymentGatewayMode: string
  paymentGatewayKey: string
  paymentGatewaySecret: string
  paymentIntegrationId: string
  paymentConfigVersion: number
}

/** A database config is authoritative only when its required credentials exist. */
export function isDatabaseConfigComplete(settings: DbShape | null): boolean {
  if (!settings || !isSupportedProvider(settings.paymentGateway) || !isPaymentMode(settings.paymentGatewayMode)) return false
  if (!settings.paymentGatewayKey || !settings.paymentGatewaySecret) return false
  return settings.paymentGateway !== 'paymob' || Boolean(settings.paymentIntegrationId)
}

export async function getActivePaymentConfig(): Promise<ActivePaymentConfig> {
  const settings = await prisma.settings.findUnique({
    where: { id: 'singleton' },
    select: {
      paymentGateway: true,
      paymentGatewayMode: true,
      paymentGatewayKey: true,
      paymentGatewaySecret: true,
      paymentIntegrationId: true,
      paymentConfigVersion: true,
    },
  }).catch(() => null)

  // Keys are stored encrypted; legacy plaintext values are read as they are.
  const decrypted = settings
    ? { ...settings, paymentGatewayKey: decryptSecret(settings.paymentGatewayKey), paymentGatewaySecret: decryptSecret(settings.paymentGatewaySecret) }
    : null

  if (isDatabaseConfigComplete(decrypted)) {
    const db = decrypted as DbShape
    return {
      provider: db.paymentGateway as PaymentProvider,
      mode: db.paymentGatewayMode as PaymentMode,
      apiKey: db.paymentGatewayKey,
      integrationId: db.paymentIntegrationId,
      verifySecret: db.paymentGatewaySecret,
      source: 'database',
      version: db.paymentConfigVersion,
    }
  }

  // Documented bootstrap fallback only. The admin UI reports this source so a
  // saved DB configuration can never silently disagree with runtime behaviour.
  const config = getServerRuntimeConfig()
  const rawGateway = config?.paymentGateway ?? process.env.PAYMENT_GATEWAY ?? 'paymob'
  const provider: PaymentProvider = isSupportedProvider(rawGateway) ? rawGateway : 'paymob'
  return {
    provider,
    mode: 'TEST',
    apiKey: provider === 'stripe'
      ? config?.stripeSecretKey ?? process.env.STRIPE_SECRET_KEY ?? ''
      : config?.paymobApiKey ?? process.env.PAYMOB_API_KEY ?? '',
    integrationId: provider === 'paymob'
      ? String(config?.paymobIntegrationId ?? process.env.PAYMOB_INTEGRATION_ID ?? '')
      : '',
    verifySecret: provider === 'stripe'
      ? config?.stripeWebhookSecret ?? process.env.STRIPE_WEBHOOK_SECRET ?? ''
      : config?.paymobHmacSecret ?? process.env.PAYMOB_HMAC_SECRET ?? '',
    source: 'environment',
    version: 0,
  }
}

/** Admin-facing status: never includes secret values. */
export async function getPaymentGatewayStatus() {
  const active = await getActivePaymentConfig()
  return {
    provider: active.provider,
    mode: active.mode,
    source: active.source,
    version: active.version,
    apiKeyConfigured: Boolean(active.apiKey),
    verifySecretConfigured: Boolean(active.verifySecret),
    integrationIdConfigured: Boolean(active.integrationId),
  }
}
