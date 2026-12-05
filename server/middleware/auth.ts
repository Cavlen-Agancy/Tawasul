import { getCookie, deleteCookie, type H3Event } from 'h3'
import { verifyJWT, type AuthUser } from '../utils/auth'
import { prisma } from '../utils/prisma'

// Requests for built assets never need the account lookup below.
const STATIC_PATH = /^\/(_nuxt|__nuxt)\/|\.(?:js|mjs|css|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf)$/i

/**
 * Resolves the caller from the auth cookie.
 *
 * The account is re-read from the database for page and API requests so a
 * deleted or deactivated account (and any role change) applies on the next
 * request instead of when the 7-day token happens to expire. A database error
 * falls back to the token payload rather than locking every session out.
 */
export default async function authMiddleware(event: H3Event) {
  const token = getCookie(event, 'auth_token')

  if (!token) {
    event.context.user = null
    return
  }

  let payload: AuthUser
  try {
    payload = verifyJWT(token)
  } catch {
    deleteCookie(event, 'auth_token')
    event.context.user = null
    return
  }

  if (STATIC_PATH.test(event.path || '')) {
    event.context.user = payload
    return
  }

  const account = await prisma.user
    .findUnique({
      where: { id: payload.userId },
      select: { email: true, accountType: true, isActive: true, passwordChangedAt: true },
    })
    .catch(() => undefined)

  if (account === null || (account && !account.isActive)) {
    deleteCookie(event, 'auth_token')
    event.context.user = null
    return
  }

  // A password reset invalidates sessions issued before it. Tokens without the
  // claim count as version 0, so existing sessions work until their next reset.
  if (account && (payload.pv ?? 0) !== (account.passwordChangedAt?.getTime() ?? 0)) {
    deleteCookie(event, 'auth_token')
    event.context.user = null
    return
  }

  event.context.user = account
    ? { userId: payload.userId, email: account.email, accountType: account.accountType }
    : payload
}
