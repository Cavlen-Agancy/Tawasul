import { defineEventHandler, readBody, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requireAdmin } from '~/server/utils/auth'
import { paymentGatewayPatchSchema, validationMessage } from '~/server/utils/validation'
import { encryptSecret, decryptSecret } from '~/server/utils/secret-box'
import { recordAudit } from '~/server/utils/audit'
import { getPaymentGatewayStatus, type PaymentMode, type PaymentProvider } from '~/server/utils/payment-config'

export default defineEventHandler(async (event) => {
  requireAdmin(event)

  const body = await readBody<unknown>(event).catch(() => undefined)
  const parsed = paymentGatewayPatchSchema.safeParse(body)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: validationMessage(parsed.error) })
  }
  const input = parsed.data

  // Local/test environments must explicitly opt into LIVE mode.
  if (input.mode === 'LIVE' && process.env.NODE_ENV !== 'production' && !input.confirmLive) {
    throw createError({ statusCode: 400, message: 'LIVE mode requires explicit confirmation outside production' })
  }

  const current = await prisma.settings.findUnique({
    where: { id: 'singleton' },
    select: {
      paymentGateway: true,
      paymentGatewayMode: true,
      paymentGatewayKey: true,
      paymentGatewaySecret: true,
      paymentIntegrationId: true,
      paymentConfigVersion: true,
    },
  })

  const keep = (value: string | undefined, existing: string | undefined) => (value && value.length > 0 ? value : existing ?? '')
  const provider = (input.provider ?? current?.paymentGateway ?? 'paymob') as PaymentProvider
  const mode = (input.mode ?? current?.paymentGatewayMode ?? 'TEST') as PaymentMode
  const apiKey = input.clearSecrets ? '' : keep(input.apiKey, decryptSecret(current?.paymentGatewayKey))
  const webhookSecret = input.clearSecrets ? '' : keep(input.webhookSecret, decryptSecret(current?.paymentGatewaySecret))
  const integrationId = input.clearSecrets ? '' : keep(input.integrationId, current?.paymentIntegrationId)

  if (!apiKey || !webhookSecret || (provider === 'paymob' && !integrationId)) {
    throw createError({ statusCode: 400, message: 'Provider credentials are incomplete' })
  }
  if (provider === 'stripe' && (mode === 'LIVE') !== apiKey.startsWith('sk_live_')) {
    throw createError({ statusCode: 400, message: 'Stripe API key does not match the selected mode' })
  }

  const switching = (input.provider !== undefined && input.provider !== current?.paymentGateway)
    || (input.mode !== undefined && input.mode !== current?.paymentGatewayMode)
  if (switching) {
    const pending = await prisma.payment.count({
      where: { status: 'PENDING', booking: { status: 'PENDING' } },
    })
    if (pending > 0) {
      throw createError({ statusCode: 400, message: 'Cannot switch provider or mode while payments are pending' })
    }
  }

  const changed = provider !== current?.paymentGateway
    || mode !== current?.paymentGatewayMode
    || apiKey !== decryptSecret(current?.paymentGatewayKey)
    || webhookSecret !== decryptSecret(current?.paymentGatewaySecret)
    || integrationId !== current?.paymentIntegrationId

  if (changed) {
    await prisma.settings.update({
      where: { id: 'singleton' },
      data: {
        paymentGateway: provider,
        paymentGatewayMode: mode,
        paymentGatewayKey: encryptSecret(apiKey),
        paymentGatewaySecret: encryptSecret(webhookSecret),
        paymentIntegrationId: integrationId,
        paymentConfigVersion: { increment: 1 },
      },
    })
  }

  await recordAudit(event, { action: 'PAYMENT_GATEWAY_UPDATE', resource: 'PAYMENT_GATEWAY', details: { provider, mode, changed, keysCleared: Boolean(input.clearSecrets) } })

  return getPaymentGatewayStatus()
})
