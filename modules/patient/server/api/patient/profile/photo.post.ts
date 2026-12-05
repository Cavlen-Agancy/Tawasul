import { defineEventHandler, readMultipartFormData, createError } from 'h3'
import fs from 'node:fs'
import path from 'node:path'
import { prisma } from '~/server/utils/prisma'
import { requireAuth } from '~/server/utils/auth'

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const IMAGE_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

function matchesImageSignature(data: Buffer, type: string): boolean {
  if (type === 'image/jpeg') return data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff
  if (type === 'image/png') return data.length > 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  if (type === 'image/webp') return data.length > 12 && data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP'
  return false
}

export default defineEventHandler(async (event) => {
  const auth = requireAuth(event, ['PATIENT'])

  const parts = await readMultipartFormData(event).catch(() => undefined)
  if (!parts || parts.length === 0) {
    throw createError({ statusCode: 400, message: 'No file uploaded' })
  }

  const file = parts.find((p) => p.name === 'file' && p.data && p.data.length > 0)
  if (!file || !file.data) {
    throw createError({ statusCode: 400, message: 'No file uploaded' })
  }

  const type = file.type ?? ''
  if (!ALLOWED_TYPES.has(type)) {
    throw createError({ statusCode: 400, message: 'Only image files are allowed' })
  }

  const maxSize = parseInt(process.env.UPLOAD_MAX_SIZE || '2097152', 10)
  if (file.data.length > maxSize) {
    throw createError({ statusCode: 400, message: 'File size exceeds maximum limit' })
  }

  // The browser-sent type is not trusted: the file bytes must really be that image.
  if (!matchesImageSignature(file.data, type)) {
    throw createError({ statusCode: 400, message: 'Only image files are allowed' })
  }

  const uploadDir = process.env.UPLOAD_PATH || './uploads'
  const patientsDir = path.join(uploadDir, 'patients')
  fs.mkdirSync(patientsDir, { recursive: true })

  const ext = IMAGE_EXT[type] ?? 'jpg'
  const filename = `${auth.userId}-${Date.now()}.${ext}`
  const fullPath = path.join(patientsDir, filename)
  fs.writeFileSync(fullPath, file.data)

  const photoPath = `/patients/${filename}`
  await prisma.user.update({
    where: { id: auth.userId },
    data: { photo: photoPath },
  })

  return { photoUrl: photoPath }
})
