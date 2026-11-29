import { defineEventHandler, readMultipartFormData, getRouterParam, createError } from 'h3'
import fs from 'node:fs'
import path from 'node:path'
import { prisma } from '~/server/utils/prisma'
import { requirePermission } from '~/server/utils/permissions'

const ALLOWED = [
  { type: 'image/jpeg', ext: 'jpg', magic: (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: 'image/png', ext: 'png', magic: (b: Buffer) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  { type: 'image/webp', ext: 'webp', magic: (b: Buffer) => b.length > 12 && b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' },
]

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'DOCTORS', 'UPDATE')
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, message: 'Doctor ID is required' })

  const doctor = await prisma.doctor.findUnique({ where: { id }, select: { userId: true } })
  if (!doctor) throw createError({ statusCode: 404, message: 'Doctor not found' })

  const parts = await readMultipartFormData(event).catch(() => undefined)
  const file = parts?.find((p) => p.name === 'file' && p.data && p.data.length > 0)
  if (!file?.data) throw createError({ statusCode: 400, message: 'No file uploaded' })
  if (file.data.length > parseInt(process.env.UPLOAD_MAX_SIZE || '2097152', 10)) {
    throw createError({ statusCode: 400, message: 'File size exceeds maximum limit' })
  }

  // Trust bytes, not the client-supplied MIME type.
  const match = ALLOWED.find((a) => a.magic(file.data as Buffer))
  if (!match) throw createError({ statusCode: 400, message: 'Only valid JPEG, PNG or WebP images are allowed' })

  const uploadDir = process.env.UPLOAD_PATH || './uploads'
  const dir = path.join(uploadDir, 'doctors')
  fs.mkdirSync(dir, { recursive: true })
  const filename = `${doctor.userId}-${Date.now()}.${match.ext}`
  fs.writeFileSync(path.join(dir, filename), file.data)

  const photoPath = `/doctors/${filename}`
  await prisma.user.update({ where: { id: doctor.userId }, data: { photo: photoPath } })
  return { photoUrl: photoPath }
})
