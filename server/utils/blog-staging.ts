import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createError, getCookie, setCookie, type H3Event } from 'h3'
import type { AuthUser } from './auth'
import type { BlogImageUpload } from './blog-upload'
import type { BlogStagingState, StagedBlogImage } from '~/modules/admin/composables/types'

const COOKIE_NAME = 'blog_staging'
const TOKEN_PATTERN = /^[a-f0-9]{32}$/
const SESSION_TTL_MS = 24 * 60 * 60 * 1000
const MAX_SWEEP = 50
const LOCK_WINDOW_MS = 2 * 60 * 1000

interface StagingSession {
  token: string
  ownerId: string
  images: StagedBlogImage[]
  coverId: string | null
  createdAt: string
  updatedAt: string
  lockedAt?: string
  attachedAt?: string
}

function stagingRoot(): string {
  return path.join(process.env.UPLOAD_PATH || './uploads', 'staging')
}

function sessionDir(token: string, root = stagingRoot()): string {
  return path.join(root, token)
}

function metaFile(token: string, root = stagingRoot()): string {
  return path.join(sessionDir(token, root), 'session.json')
}

function readSession(token: string, root = stagingRoot()): StagingSession | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(metaFile(token, root), 'utf8')) as StagingSession
    return parsed?.token === token && typeof parsed.ownerId === 'string' && Array.isArray(parsed.images)
      ? parsed
      : null
  } catch {
    return null
  }
}

function writeSession(session: StagingSession, root = stagingRoot()): void {
  const dir = sessionDir(session.token, root)
  fs.mkdirSync(dir, { recursive: true })
  const target = metaFile(session.token, root)
  const temporary = `${target}.${crypto.randomBytes(4).toString('hex')}.tmp`
  fs.writeFileSync(temporary, JSON.stringify(session))
  fs.renameSync(temporary, target)
}

/** Bounded, server-controlled cleanup. It only ever removes staging sessions. */
export function sweepAbandonedStaging(): number {
  const root = stagingRoot()
  let removed = 0
  try {
    fs.mkdirSync(root, { recursive: true })
    const candidates = fs.readdirSync(root)
      .filter((name) => TOKEN_PATTERN.test(name))
      .map((token) => ({ token, session: readSession(token, root) }))
      .filter((entry): entry is { token: string; session: StagingSession } => Boolean(entry.session))
      .filter((entry) => !entry.session.attachedAt && Date.now() - Date.parse(entry.session.updatedAt) > SESSION_TTL_MS)
      .sort((a, b) => Date.parse(a.session.updatedAt) - Date.parse(b.session.updatedAt))
      .slice(0, MAX_SWEEP)
    for (const entry of candidates) {
      fs.rmSync(sessionDir(entry.token, root), { recursive: true, force: true })
      removed += 1
    }
  } catch {
    // Cleanup is best-effort and must never break an administrator's upload.
  }
  return removed
}

/**
 * Returns the current admin's single staging session. The token lives only in
 * an httpOnly cookie, and the metadata records its owner, so another admin (or
 * a client-supplied path) cannot reuse it.
 */
export function ensureStagingSession(event: H3Event, user: AuthUser): StagingSession {
  sweepAbandonedStaging()
  const root = stagingRoot()
  const cookie = getCookie(event, COOKIE_NAME)
  const token = cookie && TOKEN_PATTERN.test(cookie) ? cookie : null
  let session = token ? readSession(token, root) : null
  if (!session || session.ownerId !== user.userId) {
    const freshToken = crypto.randomBytes(16).toString('hex')
    const now = new Date().toISOString()
    session = {
      token: freshToken,
      ownerId: user.userId,
      images: [],
      coverId: null,
      createdAt: now,
      updatedAt: now,
    }
    writeSession(session, root)
    setCookie(event, COOKIE_NAME, freshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
      path: '/',
    })
  }
  return session
}

function persist(session: StagingSession): void {
  session.updatedAt = new Date().toISOString()
  writeSession(session)
}

function publicState(session: StagingSession): BlogStagingState {
  return {
    images: [...session.images].sort((a, b) => a.position - b.position),
    coverId: session.coverId,
  }
}

export function stagedState(session: StagingSession): BlogStagingState {
  return publicState(session)
}

function stagedFile(session: StagingSession, image: StagedBlogImage): string {
  return path.join(sessionDir(session.token), `${image.id}.${image.ext}`)
}

function findImage(session: StagingSession, imageId: string): StagedBlogImage {
  const image = session.images.find((entry) => entry.id === imageId)
  if (!image) throw createError({ statusCode: 404, message: 'Staged image not found' })
  return image
}

export async function addStagedImage(
  session: StagingSession,
  upload: BlogImageUpload,
): Promise<BlogStagingState> {
  if (session.attachedAt) throw createError({ statusCode: 409, message: 'This staging session was already used' })
  const id = crypto.randomBytes(12).toString('hex')
  const image: StagedBlogImage = {
    id,
    url: `/api/admin/blog/staging/files/${session.token}/${id}`,
    alt: upload.alt,
    position: session.images.reduce((max, entry) => Math.max(max, entry.position), -1) + 1,
    ext: upload.ext,
    bytes: upload.data.length,
    createdAt: new Date().toISOString(),
  }
  fs.mkdirSync(sessionDir(session.token), { recursive: true })
  fs.writeFileSync(stagedFile(session, image), upload.data)
  session.images.push(image)
  if (!session.coverId) session.coverId = id
  persist(session)
  return publicState(session)
}

export function patchStagedImage(
  session: StagingSession,
  imageId: string,
  input: { alt?: string; isCover?: boolean },
): BlogStagingState {
  findImage(session, imageId)
  if (input.alt !== undefined) {
    const image = findImage(session, imageId)
    image.alt = input.alt.trim() || null
  }
  if (input.isCover) session.coverId = imageId
  persist(session)
  return publicState(session)
}

export function deleteStagedImage(session: StagingSession, imageId: string): BlogStagingState {
  const image = findImage(session, imageId)
  fs.rmSync(stagedFile(session, image), { force: true })
  session.images = session.images.filter((entry) => entry.id !== imageId)
  session.images.sort((a, b) => a.position - b.position).forEach((entry, index) => { entry.position = index })
  if (session.coverId === imageId) session.coverId = session.images[0]?.id ?? null
  persist(session)
  return publicState(session)
}

export function reorderStagedImages(session: StagingSession, ids: string[]): BlogStagingState {
  if (new Set(ids).size !== ids.length) {
    throw createError({ statusCode: 400, message: 'Image order contains duplicates' })
  }
  const known = new Set(session.images.map((image) => image.id))
  if (ids.length !== known.size || ids.some((id) => !known.has(id))) {
    throw createError({ statusCode: 400, message: 'Image order does not match staged images' })
  }
  ids.forEach((id, index) => { findImage(session, id).position = index })
  persist(session)
  return publicState(session)
}

export function replaceStagedImage(
  session: StagingSession,
  imageId: string,
  upload: BlogImageUpload,
): BlogStagingState {
  const image = findImage(session, imageId)
  fs.rmSync(stagedFile(session, image), { force: true })
  image.ext = upload.ext
  image.bytes = upload.data.length
  image.alt = upload.alt ?? image.alt
  fs.writeFileSync(stagedFile(session, image), upload.data)
  persist(session)
  return publicState(session)
}

export interface PreparedStagedFile {
  image: StagedBlogImage
  url: string
  filePath: string
}

/** Copies staged originals into the public upload folder with final names. */
export function prepareStagedFiles(session: StagingSession, articleId: string): PreparedStagedFile[] {
  if (session.attachedAt) throw createError({ statusCode: 409, message: 'This staging session was already used' })
  if (session.lockedAt && Date.now() - Date.parse(session.lockedAt) < LOCK_WINDOW_MS) {
    throw createError({ statusCode: 409, message: 'Article creation is already in progress' })
  }
  const ordered = [...session.images].sort((a, b) => a.position - b.position)
  const cover = ordered.find((image) => image.id === session.coverId)
  if (ordered.length === 0) throw createError({ statusCode: 400, message: 'Add at least one image' })
  if (!cover) throw createError({ statusCode: 400, message: 'Select a cover image' })

  session.lockedAt = new Date().toISOString()
  writeSession(session)

  const dir = path.join(process.env.UPLOAD_PATH || './uploads', 'blogs')
  fs.mkdirSync(dir, { recursive: true })
  const prepared: PreparedStagedFile[] = []
  try {
    for (const [index, image] of ordered.entries()) {
      const filename = `${articleId}-${Date.now()}-${index}-${crypto.randomBytes(4).toString('hex')}.${image.ext}`
      const filePath = path.join(dir, filename)
      fs.copyFileSync(stagedFile(session, image), filePath)
      prepared.push({ image, url: `/blogs/${filename}`, filePath })
    }
  } catch (error) {
    for (const file of prepared) fs.rmSync(file.filePath, { force: true })
    delete session.lockedAt
    writeSession(session)
    throw error
  }
  return prepared
}

export function rollbackPreparedFiles(files: PreparedStagedFile[], session: StagingSession): void {
  for (const file of files) fs.rmSync(file.filePath, { force: true })
  if (session.lockedAt) {
    delete session.lockedAt
    writeSession(session)
  }
}

export function finishStagingSession(session: StagingSession): void {
  session.attachedAt = new Date().toISOString()
  delete session.lockedAt
  writeSession(session)
  // Only the private staging session is removed; the copied public files stay.
  fs.rmSync(sessionDir(session.token), { recursive: true, force: true })
}

export function discardStagingSession(session: StagingSession): void {
  fs.rmSync(sessionDir(session.token), { recursive: true, force: true })
}
