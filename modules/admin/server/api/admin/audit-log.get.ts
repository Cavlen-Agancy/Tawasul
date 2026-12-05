import { defineEventHandler, getQuery } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requireAdmin } from '~/server/utils/auth'

/** GET /api/admin/audit-log: ADMIN only, newest first. Filters: resource, action, actorId, targetUserId, limit, before (ISO date). */
export default defineEventHandler(async (event) => {
  requireAdmin(event)

  const q = getQuery(event)
  const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
  const limit = Math.min(200, Math.max(1, Number.parseInt(String(q.limit ?? '50'), 10) || 50))
  const before = str(q.before) ? new Date(String(q.before)) : undefined

  const entries = await prisma.auditLog.findMany({
    where: {
      resource: str(q.resource),
      action: str(q.action),
      actorId: str(q.actorId),
      targetUserId: str(q.targetUserId),
      ...(before && !Number.isNaN(before.getTime()) ? { createdAt: { lt: before } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  })

  return { entries, nextBefore: entries.length === limit ? entries[entries.length - 1].createdAt.toISOString() : null }
})
