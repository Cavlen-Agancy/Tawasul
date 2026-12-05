import bcrypt from 'bcryptjs'
import jwt, { type SignOptions } from 'jsonwebtoken'
import crypto from 'node:crypto'
import { createError, setCookie, type H3Event } from 'h3'
import { getServerRuntimeConfig } from '~/server/utils/runtime'

export interface AuthUser {
  userId: string
  email: string
  accountType: string
  /** Password version: passwordChangedAt in ms, 0 if never changed. Old cookies lose access after a reset. */
  pv?: number
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12)
}

export function comparePassword(plain: string, hashed: string): Promise<boolean> {
  return bcrypt.compare(plain, hashed)
}

export function generateJWT(payload: AuthUser): string {
  const config = getServerRuntimeConfig()
  const secret = config?.jwtSecret ?? process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET is not set')
  const expiresIn = (config?.jwtExpiresIn ?? (process.env.JWT_EXPIRES_IN || '7d')) as SignOptions['expiresIn']
  return jwt.sign(payload, secret, { expiresIn })
}

export function verifyJWT(token: string): AuthUser {
  const secret = getServerRuntimeConfig()?.jwtSecret ?? process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET is not set')
  return jwt.verify(token, secret) as AuthUser
}

/** Reset tokens are stored as sha256 so a database read cannot be used to reset accounts. */
export function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

export function generateToken(): string {
  return crypto.randomBytes(32).toString('hex')
}

export function setAuthSessionCookie(event: H3Event, user: AuthUser): string {
  const token = generateJWT(user)
  setCookie(event, 'auth_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 60 * 60 * 24 * 7,
    path: '/',
  })
  return token
}

export function requireAuth(event: H3Event, accountTypes?: string[]): AuthUser {
  const user = event.context.user as AuthUser | null | undefined
  if (!user) {
    throw createError({ statusCode: 401, message: 'Unauthorized' })
  }
  if (accountTypes && !accountTypes.includes(user.accountType)) {
    throw createError({ statusCode: 403, message: 'Forbidden' })
  }
  return user
}

/**
 * Strict platform-administrator gate. Used for settings whose access must not
 * be delegated through the STAFF permission table.
 */
export function requireAdmin(event: H3Event): AuthUser {
  return requireAuth(event, ['ADMIN'])
}