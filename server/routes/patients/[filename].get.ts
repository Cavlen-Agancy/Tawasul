import { defineEventHandler, createError, sendStream, getRouterParam } from 'h3'
import fs from 'node:fs'
import path from 'node:path'
import { requireAuth } from '~/server/utils/auth'
import { prisma } from '~/server/utils/prisma'

const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp'])

const CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

export default defineEventHandler(async (event) => {
  const filename = getRouterParam(event, 'filename')
  if (!filename || filename.includes('/') || filename.includes('\\') || filename.startsWith('.')) {
    throw createError({ statusCode: 400, message: 'Invalid file name' })
  }

  // Patient photos are private: owner, their confirmed doctor, admin, or staff who can read patients.
  const auth = requireAuth(event)
  const ownerId = filename.split('-')[0]
  if (auth.userId !== ownerId) {
    const viewer = await prisma.user.findUnique({ where: { id: auth.userId }, select: { accountType: true, isActive: true } })
    if (!viewer || !viewer.isActive) {
      throw createError({ statusCode: 401, message: 'Unauthorized' })
    }
    let allowed = false
    if (viewer.accountType === 'ADMIN') {
      allowed = true
    } else if (viewer.accountType === 'STAFF') {
      allowed = (await prisma.permission.count({ where: { userId: auth.userId, resource: 'PATIENTS', action: 'READ' } })) > 0
    } else if (viewer.accountType === 'DOCTOR') {
      allowed = (await prisma.booking.count({
        where: { userId: ownerId, status: 'CONFIRMED', doctor: { userId: auth.userId } },
      })) > 0
    }
    if (!allowed) {
      throw createError({ statusCode: 403, message: 'Forbidden' })
    }
  }

  const ext = path.extname(filename).toLowerCase()
  if (!ALLOWED_EXT.has(ext)) {
    throw createError({ statusCode: 400, message: 'Invalid file type' })
  }

  const uploadDir = process.env.UPLOAD_PATH || './uploads'
  const fullPath = path.resolve(uploadDir, 'patients', filename)

  if (!fs.existsSync(fullPath)) {
    throw createError({ statusCode: 404, message: 'File not found' })
  }

  const stat = fs.statSync(fullPath)
  const stream = fs.createReadStream(fullPath)

  event.node.res.statusCode = 200
  event.node.res.setHeader('Content-Type', CONTENT_TYPES[ext] ?? 'application/octet-stream')
  event.node.res.setHeader('Content-Length', stat.size)
  event.node.res.setHeader('Cache-Control', 'private, max-age=300')

  return sendStream(event, stream)
})