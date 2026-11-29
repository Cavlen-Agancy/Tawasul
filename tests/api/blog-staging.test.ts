import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { prisma } from '~/server/utils/prisma'
import getStaging from '~/modules/admin/server/api/admin/blog/staging/index.get'
import postStaging from '~/modules/admin/server/api/admin/blog/staging/index.post'
import createFromStaging from '~/modules/admin/server/api/admin/blog/staging/create.post'
import stagedFile from '~/modules/admin/server/api/admin/blog/staging/files/[token]/[imageId].get'
import { createApiEvent, createTestUser, deleteTestUser, getSetCookie } from './helpers'

vi.mock('~/server/utils/blog-upload', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~/server/utils/blog-upload')>()
  return {
    ...actual,
    readBlogImageUpload: vi.fn(async () => ({
      data: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]),
      ext: 'jpg',
      alt: 'Staged alt',
      replaceImageId: null,
      replaceLegacy: false,
    })),
  }
})

const originalUploadPath = process.env.UPLOAD_PATH
let root: string
let admin: { user: { userId: string; email: string; accountType: string } }
let staff: { user: { userId: string; email: string; accountType: string } }
let adminUserIds: string[] = []
const createdArticleIds: string[] = []

function stagingCookie(event: ReturnType<typeof createApiEvent>): string {
  const raw = getSetCookie(event).find((cookie) => cookie.startsWith('blog_staging='))
  const token = raw?.match(/^blog_staging=([^;]*)/)?.[1]
  expect(token).toBeTruthy()
  return token!
}

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'tawasul-staging-api-'))
  process.env.UPLOAD_PATH = root
  const adminRow = await createTestUser({ accountType: 'ADMIN', email: `staging-admin-${Date.now()}@test.com` })
  const staffRow = await createTestUser({ accountType: 'STAFF', email: `staging-staff-${Date.now()}@test.com` })
  adminUserIds = [adminRow.id, staffRow.id]
  admin = { user: { userId: adminRow.id, email: adminRow.email, accountType: 'ADMIN' } }
  staff = { user: { userId: staffRow.id, email: staffRow.email, accountType: 'STAFF' } }
})

afterAll(async () => {
  for (const id of createdArticleIds) await prisma.blogPost.deleteMany({ where: { id } })
  for (const id of adminUserIds) await deleteTestUser(id)
  if (originalUploadPath === undefined) delete process.env.UPLOAD_PATH
  else process.env.UPLOAD_PATH = originalUploadPath
  if (root) fs.rmSync(root, { recursive: true, force: true })
})

describe('admin blog staging API', () => {
  it('requires ADMIN for staging and exposes only owner-bound images', async () => {
    await expect(getStaging(createApiEvent({ context: staff }))).rejects.toMatchObject({ statusCode: 403 })
    await expect(postStaging(createApiEvent({ context: staff }))).rejects.toMatchObject({ statusCode: 403 })

    const first = createApiEvent({ context: admin })
    const initial = await getStaging(first)
    expect(initial).toMatchObject({ images: [], coverId: null })
    const token = stagingCookie(first)

    const uploaded = await postStaging(createApiEvent({
      cookies: { blog_staging: token }, context: admin,
    })) as { images: Array<{ id: string; url: string }>; coverId: string }
    expect(uploaded.images).toHaveLength(1)
    expect(uploaded.coverId).toBe(uploaded.images[0]!.id)

    const imageId = uploaded.images[0]!.id
    const preview = await stagedFile(createApiEvent({
      cookies: { blog_staging: token },
      context: { ...admin, params: { token, imageId } },
    }))
    expect(Buffer.from(preview as Uint8Array)).toEqual(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]))
    await expect(stagedFile(createApiEvent({
      context: { ...staff, params: { token, imageId } },
    }))).rejects.toMatchObject({ statusCode: 403 })
    await expect(stagedFile(createApiEvent({
      context: { params: { token, imageId } },
    }))).rejects.toMatchObject({ statusCode: 401 })
  })

  it('creates no article until final confirmation and preserves staging after a failed final attempt', async () => {
    const first = createApiEvent({ context: admin })
    await getStaging(first)
    const token = stagingCookie(first)
    const state = await postStaging(createApiEvent({
      cookies: { blog_staging: token }, context: admin,
    })) as { images: Array<{ id: string; url: string }>; coverId: string }

    const before = await prisma.blogPost.count()
    await expect(createFromStaging(createApiEvent({
      cookies: { blog_staging: token }, context: admin,
      body: { title: 'x', excerpt: 'x', body: 'x', author: 'x', coverImageId: state.coverId },
    }))).rejects.toMatchObject({ statusCode: 400 })
    expect(await prisma.blogPost.count()).toBe(before)

    const stillStaged = await getStaging(createApiEvent({ cookies: { blog_staging: token }, context: admin })) as { images: unknown[] }
    expect(stillStaged.images).toHaveLength(1)

    const article = await createFromStaging(createApiEvent({
      cookies: { blog_staging: token }, context: admin,
      body: {
        title: 'QA Staged Article', slug: 'client-override', excerpt: 'Summary', body: 'Body text', author: 'QA',
        status: 'DRAFT', coverImageId: state.coverId,
      },
    })) as { id: string; coverImage: string; images: Array<{ url: string }>; slug: string }
    createdArticleIds.push(article.id)
    expect(article.slug).toBe('qa-staged-article')
    expect(article.slug).not.toBe('client-override')

    const row = await prisma.blogPost.findUnique({ where: { id: article.id }, include: { images: true } })
    expect(row?.coverImage).toBe(article.coverImage)
    expect(row?.images).toHaveLength(1)
    expect(row?.images[0]!.url).toBe(article.coverImage)
    expect(await getStaging(createApiEvent({ cookies: { blog_staging: token }, context: admin })))
      .toMatchObject({ images: [], coverId: null })

    const file = path.join(root, 'blogs', path.basename(article.images[0]!.url))
    expect(fs.existsSync(file)).toBe(true)
    fs.rmSync(file, { force: true })
  })
})
