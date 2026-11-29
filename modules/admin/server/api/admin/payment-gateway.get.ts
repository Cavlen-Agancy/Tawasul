import { defineEventHandler } from 'h3'
import { requireAdmin } from '~/server/utils/auth'
import { getPaymentGatewayStatus } from '~/server/utils/payment-config'

/** ADMIN-only payment gateway status. No secret values are returned. */
export default defineEventHandler(async (event) => {
  requireAdmin(event)
  return getPaymentGatewayStatus()
})
