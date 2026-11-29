import { defineEventHandler, getRouterParam, createError, sendStream } from 'h3'
import fs from 'node:fs'
import path from 'node:path'

const TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
}

export default defineEventHandler(async (event) => {
  const filename = getRouterParam(event, 'filename')
  if (!filename || filename.includes('/') || filename.includes('\\') || filename.startsWith('.')) {
    throw createError({ statusCode: 400, message: 'Invalid file name' })
  }
  const ext = path.extname(filename).toLowerCase()
  if (!TYPES[ext]) throw createError({ statusCode: 404, message: 'File not found' })
  const fullPath = path.resolve(process.env.UPLOAD_PATH || './uploads', 'blogs', filename)
  if (!fs.existsSync(fullPath)) throw createError({ statusCode: 404, message: 'File not found' })
  const stat = fs.statSync(fullPath)
  event.node.res.setHeader('Content-Type', TYPES[ext]!)
  event.node.res.setHeader('Content-Length', stat.size)
  event.node.res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  return sendStream(event, fs.createReadStream(fullPath))
})
