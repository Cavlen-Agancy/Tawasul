import fs from 'node:fs'
import path from 'node:path'
import { defineEventHandler, getRouterParam, createError, setHeader } from 'h3'
import { requireAdmin } from '~/server/utils/auth'
import { ensureStagingSession } from '~/server/utils/blog-staging'

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

/** Admin-only preview of a staged image. Never a public upload URL. */
export default defineEventHandler(async (event) => {
  const user = requireAdmin(event)
  const token = getRouterParam(event, 'token') ?? ''
  const imageId = getRouterParam(event, 'imageId') ?? ''
  if (!/^[a-f0-9]{32}$/.test(token) || !/^[a-f0-9]{24}$/.test(imageId)) {
    throw createError({ statusCode: 404, message: 'Staged image not found' })
  }
  const session = ensureStagingSession(event, user)
  if (session.token !== token) throw createError({ statusCode: 404, message: 'Staged image not found' })
  const image = session.images.find((entry) => entry.id === imageId)
  if (!image || !TYPES[image.ext]) throw createError({ statusCode: 404, message: 'Staged image not found' })

  const file = path.join(process.env.UPLOAD_PATH || './uploads', 'staging', token, `${image.id}.${image.ext}`)
  if (!fs.existsSync(file)) throw createError({ statusCode: 404, message: 'Staged image not found' })
  setHeader(event, 'Content-Type', TYPES[image.ext]!)
  setHeader(event, 'Cache-Control', 'private, no-store')
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  return fs.readFileSync(file)
})
