import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { createError, readMultipartFormData, type H3Event } from 'h3'

const ALLOWED = [
  { ext: 'jpg', magic: (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'png', magic: (b: Buffer) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  { ext: 'webp', magic: (b: Buffer) => b.length > 12 && b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' },
]

const UPLOAD_URL_PREFIX = '/blogs/'

export function maxBlogImageBytes(): number {
  const configured = Number.parseInt(process.env.UPLOAD_MAX_SIZE || '2097152', 10)
  return Number.isFinite(configured) && configured > 0 ? configured : 2097152
}

/** Returns the extension only when the bytes match a supported image signature. */
export function blogImageExtension(data: Buffer): string | null {
  return ALLOWED.find((entry) => entry.magic(data))?.ext ?? null
}

export interface BlogImageUpload {
  data: Buffer
  ext: string
  alt: string | null
  replaceImageId: string | null
  replaceLegacy: boolean
}

function field(parts: Awaited<ReturnType<typeof readMultipartFormData>>, name: string): string | null {
  const value = parts?.find((part) => part.name === name && part.data)?.data?.toString('utf8').trim()
  return value ? value : null
}

/**
 * Reads and validates one gallery image upload. Both the gallery endpoint and
 * the legacy cover endpoint share this path so size/signature rules cannot
 * drift apart.
 */
export async function readBlogImageUpload(event: H3Event): Promise<BlogImageUpload> {
  const parts = await readMultipartFormData(event).catch(() => undefined)
  const file = parts?.find((part) => part.name === 'file' && part.data && part.data.length > 0)
  if (!file?.data) throw createError({ statusCode: 400, message: 'No file uploaded' })
  if (file.data.length > maxBlogImageBytes()) {
    throw createError({ statusCode: 400, message: 'File size exceeds maximum limit' })
  }
  const data = Buffer.from(file.data)
  const ext = blogImageExtension(data)
  if (!ext) throw createError({ statusCode: 400, message: 'Only valid JPEG, PNG or WebP images are allowed' })

  return {
    data,
    ext,
    alt: field(parts, 'alt')?.slice(0, 160) ?? null,
    replaceImageId: field(parts, 'replaceImageId')?.slice(0, 64) ?? null,
    replaceLegacy: field(parts, 'replaceLegacy') === 'true',
  }
}

/**
 * Stores the original bytes without recompression. The returned value is the
 * public URL, never a filesystem path.
 */
export function saveBlogImageFile(articleId: string, data: Buffer, ext: string): string {
  const dir = path.join(process.env.UPLOAD_PATH || './uploads', 'blogs')
  fs.mkdirSync(dir, { recursive: true })
  const filename = `${articleId}-${Date.now()}-${randomBytes(4).toString('hex')}.${ext}`
  fs.writeFileSync(path.join(dir, filename), data)
  return `${UPLOAD_URL_PREFIX}${filename}`
}

/**
 * Removes a file created by `saveBlogImageFile` when the surrounding database
 * transaction fails. It refuses any URL that does not look like a managed
 * blog upload, so it can never delete an arbitrary path.
 */
export function removeBlogImageFile(url: string): void {
  if (!url.startsWith(UPLOAD_URL_PREFIX)) return
  const filename = url.slice(UPLOAD_URL_PREFIX.length)
  if (!filename || filename.includes('/') || filename.includes('\\') || filename.startsWith('.')) return
  const dir = path.join(process.env.UPLOAD_PATH || './uploads', 'blogs')
  fs.rmSync(path.join(dir, filename), { force: true })
}
