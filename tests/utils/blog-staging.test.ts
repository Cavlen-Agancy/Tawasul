import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { AuthUser } from '~/server/utils/auth'
import type { BlogImageUpload } from '~/server/utils/blog-upload'
import {
  addStagedImage,
  deleteStagedImage,
  ensureStagingSession,
  finishStagingSession,
  patchStagedImage,
  prepareStagedFiles,
  reorderStagedImages,
  sweepAbandonedStaging,
} from '~/server/utils/blog-staging'
import { createApiEvent } from '../api/helpers'

const originalUploadPath = process.env.UPLOAD_PATH
let root: string

const adminA: AuthUser = { userId: 'admin-a', email: 'a@example.test', accountType: 'ADMIN' }
const adminB: AuthUser = { userId: 'admin-b', email: 'b@example.test', accountType: 'ADMIN' }

function upload(alt: string | null = null): BlogImageUpload {
  return {
    data: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]),
    ext: 'jpg',
    alt,
    replaceImageId: null,
    replaceLegacy: false,
  }
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'tawasul-staging-'))
  process.env.UPLOAD_PATH = root
})

afterAll(() => {
  if (originalUploadPath === undefined) delete process.env.UPLOAD_PATH
  else process.env.UPLOAD_PATH = originalUploadPath
  if (root) fs.rmSync(root, { recursive: true, force: true })
})

describe('blog staged uploads', () => {
  it('creates owner-bound opaque sessions and isolates staged images', async () => {
    const sessionA = ensureStagingSession(createApiEvent(), adminA)
    const sessionB = ensureStagingSession(createApiEvent(), adminB)
    expect(sessionA.token).toMatch(/^[a-f0-9]{32}$/)
    expect(sessionB.token).not.toBe(sessionA.token)
    expect(sessionA.ownerId).toBe(adminA.userId)

    const state = await addStagedImage(sessionA, upload('First image'))
    const imageId = state.images[0]!.id
    expect(imageId).toMatch(/^[a-f0-9]{24}$/)
    expect(state.coverId).toBe(imageId)
    expect(state.images[0]!.url).toBe(`/api/admin/blog/staging/files/${sessionA.token}/${imageId}`)

    expect(() => patchStagedImage(sessionB, imageId, { isCover: true })).toThrow(/Staged image not found/)
    expect(() => deleteStagedImage(sessionB, imageId)).toThrow(/Staged image not found/)
  })

  it('keeps one cover through reorder and removal', async () => {
    const session = ensureStagingSession(createApiEvent(), adminA)
    const first = (await addStagedImage(session, upload('First'))).images[0]!.id
    const second = (await addStagedImage(session, upload('Second'))).images[1]!.id
    const third = (await addStagedImage(session, upload('Third'))).images[2]!.id

    const reordered = reorderStagedImages(session, [third, first, second])
    expect(reordered.images.map((image) => image.id)).toEqual([third, first, second])
    expect(reordered.coverId).toBe(first)

    patchStagedImage(session, third, { isCover: true })
    expect(session.coverId).toBe(third)
    const afterRemove = deleteStagedImage(session, third)
    expect(afterRemove.coverId).toBe(first)
    expect(afterRemove.images).toHaveLength(2)
  })

  it('copies staged originals on finalisation and never deletes them during cleanup', async () => {
    const session = ensureStagingSession(createApiEvent(), adminA)
    await addStagedImage(session, upload('Cover'))
    const prepared = prepareStagedFiles(session, 'article-1')
    expect(prepared).toHaveLength(1)
    expect(fs.existsSync(prepared[0]!.filePath)).toBe(true)
    expect(fs.readFileSync(prepared[0]!.filePath)).toEqual(upload().data)

    finishStagingSession(session)
    expect(fs.existsSync(path.join(root, 'staging', session.token))).toBe(false)
    sweepAbandonedStaging()
    expect(fs.existsSync(prepared[0]!.filePath)).toBe(true)
    fs.rmSync(prepared[0]!.filePath, { force: true })
  })

  it('bounds abandoned-session cleanup to old staging sessions', async () => {
    const session = ensureStagingSession(createApiEvent(), adminA)
    await addStagedImage(session, upload('Abandoned'))
    expect(sweepAbandonedStaging()).toBe(0)

    const metaPath = path.join(root, 'staging', session.token, 'session.json')
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { updatedAt: string }
    meta.updatedAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString()
    fs.writeFileSync(metaPath, JSON.stringify(meta))

    expect(sweepAbandonedStaging()).toBe(1)
    expect(fs.existsSync(path.join(root, 'staging', session.token))).toBe(false)
  })
})
