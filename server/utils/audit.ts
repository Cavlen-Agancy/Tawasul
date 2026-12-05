import type { H3Event } from 'h3'
import type { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { clientIp } from './rate-limit'
import type { AuthUser } from './auth'

export interface AuditEntry {
  action: string
  resource: 'PATIENT' | 'SESSION_NOTE' | 'PAYMENT' | 'PAYMENT_GATEWAY' | 'STAFF' | 'ACCOUNT'
  resourceId?: string | null
  targetUserId?: string | null
  /** Facts about the action. Never put passwords, keys, tokens or message text here. */
  details?: Record<string, unknown>
}

/**
 * Appends one audit row (who, what, when, from which account and IP).
 * Best effort: a failure is logged and never changes the response of the
 * request being audited.
 */
export async function recordAudit(event: H3Event, entry: AuditEntry): Promise<void> {
  try {
    const actor = event.context.user as AuthUser | null | undefined
    await prisma.auditLog.create({
      data: {
        actorId: actor?.userId ?? null,
        actorEmail: actor?.email ?? null,
        actorType: actor?.accountType ?? null,
        action: entry.action,
        resource: entry.resource,
        resourceId: entry.resourceId ?? null,
        targetUserId: entry.targetUserId ?? null,
        details: (entry.details ?? undefined) as Prisma.InputJsonValue | undefined,
        ip: clientIp(event),
      },
    })
  } catch (error) {
    console.error('[audit] Could not record audit entry:', (error as Error).message)
  }
}
