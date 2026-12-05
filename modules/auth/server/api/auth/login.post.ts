import { defineEventHandler, readBody, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { comparePassword, setAuthSessionCookie } from '~/server/utils/auth'
import { loginSchema, validationMessage } from '~/server/utils/validation'
import { clientIp, enforceRateLimit, rateLimitExceeded, rateLimitHit, rateLimitReset, tooManyRequests } from '~/server/utils/rate-limit'

const LOGIN_WINDOW_MS = 15 * 60 * 1000
const MAX_IP_ATTEMPTS = 30
const MAX_EMAIL_FAILURES = 8

function safeUser(user: {
  id: string
  name: string
  email: string
  photo: string | null
  accountType: string
  permissions?: { resource: string; action: string }[]
}) {
  const res: {
    id: string
    name: string
    email: string
    photo?: string
    accountType: string
    permissions?: { resource: string; action: string }[]
  } = {
    id: user.id,
    name: user.name,
    email: user.email,
    photo: user.photo ?? undefined,
    accountType: user.accountType,
  }

  if (user.accountType === 'STAFF' && user.permissions) {
    res.permissions = user.permissions.map((p) => ({ resource: p.resource, action: p.action }))
  }

  return res
}

export default defineEventHandler(async (event) => {
  const body = await readBody<unknown>(event).catch(() => undefined)
  const parsed = loginSchema.safeParse(body)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: validationMessage(parsed.error) })
  }
  const { email, password } = parsed.data

  enforceRateLimit(`login:ip:${clientIp(event)}`, MAX_IP_ATTEMPTS, LOGIN_WINDOW_MS)
  const emailKey = `login:email:${email.toLowerCase()}`
  if (rateLimitExceeded(emailKey, MAX_EMAIL_FAILURES)) tooManyRequests()
  const failLogin = (): never => {
    rateLimitHit(emailKey, MAX_EMAIL_FAILURES, LOGIN_WINDOW_MS)
    throw createError({ statusCode: 401, message: 'Invalid credentials' })
  }

  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    include: {
      permissions: {
        select: { resource: true, action: true },
      },
    },
  })

  if (!user) {
    return failLogin()
  }

  const valid = await comparePassword(password, user.password)
  if (!valid) {
    return failLogin()
  }
  rateLimitReset(emailKey)

  if (!user.isActive) {
    throw createError({ statusCode: 403, message: 'Your account has been deactivated' })
  }

  setAuthSessionCookie(event, {
    userId: user.id,
    email: user.email,
    accountType: user.accountType,
    pv: user.passwordChangedAt ? user.passwordChangedAt.getTime() : 0,
  })

  return safeUser(user)
})
