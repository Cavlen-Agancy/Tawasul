import { createError, getRequestHeader, type H3Event } from 'h3'

/**
 * Small in-memory fixed-window limiter. State is per server process and resets
 * on restart, which is enough to stop password guessing, email bombing and
 * booking spam without adding a dependency.
 */
interface Bucket {
  count: number
  resetAt: number
}

const buckets = new Map<string, Bucket>()
let lastSweep = 0

function sweep(now: number) {
  if (now - lastSweep < 60_000) return
  lastSweep = now
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key)
  }
}

/** Tests call handlers directly from one process; they opt in with RATE_LIMIT_ENABLED=1. */
function disabled(): boolean {
  return process.env.NODE_ENV === 'test' && process.env.RATE_LIMIT_ENABLED !== '1'
}

export function clientIp(event: H3Event): string {
  const forwarded = getRequestHeader(event, 'x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || event.node.req.socket?.remoteAddress || 'unknown'
}

/** Counts one hit. Returns false when the key is over its limit. */
export function rateLimitHit(key: string, limit: number, windowMs: number): boolean {
  if (disabled()) return true
  const now = Date.now()
  sweep(now)
  const bucket = buckets.get(key)
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return true
  }
  bucket.count += 1
  return bucket.count <= limit
}

/** True when the key has already used up its limit (does not count a hit). */
export function rateLimitExceeded(key: string, limit: number): boolean {
  if (disabled()) return false
  const bucket = buckets.get(key)
  return Boolean(bucket && bucket.resetAt > Date.now() && bucket.count >= limit)
}

export function rateLimitReset(key: string): void {
  buckets.delete(key)
}

export function tooManyRequests(): never {
  throw createError({ statusCode: 429, message: 'Too many attempts. Please try again later.' })
}

/** Counts a hit and throws 429 when over the limit. */
export function enforceRateLimit(key: string, limit: number, windowMs: number): void {
  if (!rateLimitHit(key, limit, windowMs)) tooManyRequests()
}

export function __resetRateLimits(): void {
  buckets.clear()
}
