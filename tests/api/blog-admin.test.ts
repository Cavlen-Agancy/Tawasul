import { describe, expect, it, afterAll } from 'vitest'
import { prisma } from '~/server/utils/prisma'
import getHandler from '~/modules/admin/server/api/admin/blog/index.get'
import postHandler from '~/modules/admin/server/api/admin/blog/index.post'
import patchHandler from '~/modules/admin/server/api/admin/blog/[id].patch'
import deleteHandler from '~/modules/admin/server/api/admin/blog/[id].delete'
import imagePatchHandler from '~/modules/admin/server/api/admin/blog/[id]/images/[imageId].patch'
import imageDeleteHandler from '~/modules/admin/server/api/admin/blog/[id]/images/[imageId].delete'
import reorderHandler from '~/modules/admin/server/api/admin/blog/[id]/images/reorder.patch'
import publicList from '~/server/api/public/blog/index.get'
import publicDetail from '~/server/api/public/blog/[slug].get'
import { createApiEvent, createTestUser, deleteTestUser } from './helpers'

const created: string[] = []
const users: string[] = []

async function account(type: 'ADMIN' | 'STAFF' | 'DOCTOR' | 'PATIENT') {
  const u = await createTestUser({
    accountType: type,
    emailVerified: true,
    email: `blog-${type}-${Date.now()}-${Math.random()}@test.com`,
    permissions: type === 'STAFF' ? [{ resource: 'SETTINGS', action: 'UPDATE' }] : [],
  })
  users.push(u.id)
  return { user: { userId: u.id, email: u.email, accountType: type } }
}

afterAll(async () => {
  await prisma.blogPost.deleteMany({ where: { id: { in: created } } }).catch(() => undefined)
  await Promise.all(users.map((id) => deleteTestUser(id)))
})

describe('blog APIs', () => {
  it('denies non-admin writes and allows ADMIN', async () => {
    for (const type of ['STAFF', 'DOCTOR', 'PATIENT'] as const) {
      const ctx = await account(type)
      await expect(postHandler(createApiEvent({
        method: 'POST', url: '/api/admin/blog', context: ctx,
        body: { title: 'Denied', excerpt: 'x', body: 'x', author: 'x' },
      }))).rejects.toMatchObject({ statusCode: 403 })
    }
    const admin = await account('ADMIN')
    const res = await postHandler(createApiEvent({
      method: 'POST', url: '/api/admin/blog', context: admin,
      body: { title: 'QA Article', excerpt: 'Summary', body: 'Body text', author: 'Tawasul', status: 'PUBLISHED' },
    })) as { id: string; slug: string; status: string }
    created.push(res.id)
    expect(res.status).toBe('PUBLISHED')
    expect(res.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  })

  it('public APIs expose only published articles and no admin fields', async () => {
    const admin = await account('ADMIN')
    const draft = await postHandler(createApiEvent({
      method: 'POST', url: '/api/admin/blog', context: admin,
      body: { title: 'QA Draft', excerpt: 'Draft', body: 'Hidden', author: 'Tawasul' },
    })) as { id: string; slug: string }
    created.push(draft.id)

    const list = await publicList(createApiEvent({ method: 'GET', url: '/api/public/blog' })) as { articles: Array<Record<string, unknown>> }
    expect(list.articles.some((a) => a.slug === draft.slug)).toBe(false)
    for (const a of list.articles) {
      expect(a).not.toHaveProperty('status')
      expect(a).not.toHaveProperty('createdAt')
    }
    await expect(publicDetail(createApiEvent({
      method: 'GET', url: `/api/public/blog/${draft.slug}`, context: { params: { slug: draft.slug } },
    }))).rejects.toMatchObject({ statusCode: 404 })
  })

  it('deletes only the targeted article and reports the confirmed id', async () => {
    const admin = await account('ADMIN')
    const first = await postHandler(createApiEvent({
      method: 'POST', url: '/api/admin/blog', context: admin,
      body: { title: 'Delete target', excerpt: 'x', body: 'x', author: 'Tawasul', status: 'PUBLISHED' },
    })) as { id: string }
    const second = await postHandler(createApiEvent({
      method: 'POST', url: '/api/admin/blog', context: admin,
      body: { title: 'Delete survivor', excerpt: 'x', body: 'x', author: 'Tawasul', status: 'PUBLISHED' },
    })) as { id: string }
    created.push(first.id, second.id)

    const result = await deleteHandler(createApiEvent({
      method: 'DELETE', url: `/api/admin/blog/${first.id}`, context: { ...admin, params: { id: first.id } },
    })) as { success: boolean; id: string }
    expect(result).toEqual({ success: true, id: first.id })
    expect(await prisma.blogPost.findUnique({ where: { id: first.id } })).toBeNull()
    expect(await prisma.blogPost.findUnique({ where: { id: second.id } })).not.toBeNull()

    const list = await publicList(createApiEvent({ method: 'GET', url: '/api/public/blog' })) as { articles: Array<{ id: string }> }
    expect(list.articles.some((article) => article.id === first.id)).toBe(false)
    expect(list.articles.some((article) => article.id === second.id)).toBe(true)
  })

  it('denies deleting an article without ADMIN', async () => {
    const admin = await account('ADMIN')
    const patient = await account('PATIENT')
    const article = await postHandler(createApiEvent({
      method: 'POST', url: '/api/admin/blog', context: admin,
      body: { title: 'Protected article', excerpt: 'x', body: 'x', author: 'Tawasul' },
    })) as { id: string }
    created.push(article.id)

    await expect(deleteHandler(createApiEvent({
      method: 'DELETE', url: `/api/admin/blog/${article.id}`,
      context: { ...patient, params: { id: article.id } },
    }))).rejects.toMatchObject({ statusCode: 403 })
    expect(await prisma.blogPost.findUnique({ where: { id: article.id } })).not.toBeNull()
  })

  it('paginates the admin grid with nine articles per page', async () => {
    const admin = await account('ADMIN')
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const rows = await Promise.all(Array.from({ length: 10 }, (_, index) =>
      postHandler(createApiEvent({
        method: 'POST', url: '/api/admin/blog', context: admin,
        body: {
          title: `Pagination article ${index}`,
          slug: `qa-pagination-${stamp}-${index}`,
          excerpt: 'x', body: 'x', author: 'Tawasul', status: 'PUBLISHED',
        },
      })) as Promise<{ id: string }>,
    ))
    created.push(...rows.map((row) => row.id))

    const first = await getHandler(createApiEvent({
      method: 'GET', url: '/api/admin/blog?page=1&pageSize=9', context: admin,
    })) as { articles: Array<{ id: string }>; page: number; pageSize: number; total: number; totalPages: number }
    expect(first.page).toBe(1)
    expect(first.pageSize).toBe(9)
    expect(first.articles).toHaveLength(9)
    expect(first.total).toBeGreaterThanOrEqual(10)
    expect(first.totalPages).toBe(Math.max(1, Math.ceil(first.total / 9)))

    const ids = new Set(first.articles.map((article) => article.id))
    expect(ids.size).toBe(9)

    const second = await getHandler(createApiEvent({
      method: 'GET', url: '/api/admin/blog?page=2&pageSize=9', context: admin,
    })) as { articles: Array<{ id: string }>; page: number }
    expect(second.page).toBe(2)
    expect(second.articles.length).toBeGreaterThan(0)
    expect(second.articles.every((article) => !ids.has(article.id))).toBe(true)
  })

  it('generates slugs from titles, ignores client slugs and preserves them on edit', async () => {
    const admin = await account('ADMIN')
    const res = await postHandler(createApiEvent({
      method: 'POST', url: '/api/admin/blog', context: admin,
      body: { title: 'QA Transition', slug: 'client-override', excerpt: 'x', body: 'x', author: 'Tawasul' },
    })) as { id: string; slug: string }
    created.push(res.id)
    expect(res.slug).toBe('qa-transition')
    expect(res.slug).not.toBe('client-override')

    const arabic = await postHandler(createApiEvent({
      method: 'POST', url: '/api/admin/blog', context: admin,
      body: { title: 'مرحبا بالعالم', excerpt: 'x', body: 'x', author: 'Tawasul' },
    })) as { id: string; slug: string }
    created.push(arabic.id)
    expect(arabic.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    expect(arabic.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

    const mixed = await postHandler(createApiEvent({
      method: 'POST', url: '/api/admin/blog', context: admin,
      body: { title: 'تجربة Test 123', excerpt: 'x', body: 'x', author: 'Tawasul' },
    })) as { id: string; slug: string }
    created.push(mixed.id)
    expect(mixed.slug).toBe('tjrba-test-123')

    const symbols = await postHandler(createApiEvent({
      method: 'POST', url: '/api/admin/blog', context: admin,
      body: { title: '!!! ??? ...', excerpt: 'x', body: 'x', author: 'Tawasul' },
    })) as { id: string; slug: string }
    created.push(symbols.id)
    expect(symbols.slug).toMatch(/^article-[a-f0-9]{24}$/)

    await expect(postHandler(createApiEvent({
      method: 'POST', url: '/api/admin/blog', context: admin,
      body: { title: '   ', excerpt: 'x', body: 'x', author: 'Tawasul' },
    }))).rejects.toMatchObject({ statusCode: 400 })

    const draftEdit = await patchHandler(createApiEvent({
      method: 'PATCH', url: `/api/admin/blog/${res.id}`, context: { ...admin, params: { id: res.id } },
      body: { title: 'Draft Title Changed', slug: 'hijacked-draft-slug' },
    })) as { slug: string }
    expect(draftEdit.slug).toBe('qa-transition')

    const published = await patchHandler(createApiEvent({
      method: 'PATCH', url: `/api/admin/blog/${res.id}`, context: { ...admin, params: { id: res.id } },
      body: { status: 'PUBLISHED', title: 'A Different Title', slug: 'hijacked-slug' },
    })) as { status: string; publishedAt: string; slug: string }
    expect(published.status).toBe('PUBLISHED')
    expect(published.publishedAt).toBeTruthy()
    expect(published.slug).toBe('qa-transition')
  })

  it('resolves duplicate and concurrent titles with unique deterministic suffixes', async () => {
    const admin = await account('ADMIN')
    const base = `Duplicate QA ${Date.now()}`
    const first = await postHandler(createApiEvent({
      method: 'POST', url: '/api/admin/blog', context: admin,
      body: { title: base, excerpt: 'x', body: 'x', author: 'Tawasul' },
    })) as { id: string; slug: string }
    created.push(first.id)

    const second = await postHandler(createApiEvent({
      method: 'POST', url: '/api/admin/blog', context: admin,
      body: { title: base, excerpt: 'x', body: 'x', author: 'Tawasul' },
    })) as { id: string; slug: string }
    created.push(second.id)
    expect(second.slug).toBe(`${first.slug}-2`)

    const stamp = Date.now()
    const concurrent = await Promise.all([0, 1, 2].map((index) => postHandler(createApiEvent({
      method: 'POST', url: '/api/admin/blog', context: admin,
      body: { title: `Concurrent QA ${stamp} ${index}`, slug: `client-${index}`, excerpt: 'x', body: 'x', author: 'Tawasul' },
    })) as Promise<{ id: string; slug: string }>))
    created.push(...concurrent.map((entry) => entry.id))
    expect(new Set(concurrent.map((entry) => entry.slug)).size).toBe(3)
    expect(concurrent.every((entry) => entry.slug.startsWith('concurrent-qa-'))).toBe(true)
    expect(concurrent.every((entry) => entry.slug.startsWith('client-'))).toBe(false)
  })

  it('manages cover, alt text, order and cover fallback in the gallery', async () => {
    const admin = await account('ADMIN')
    const article = await postHandler(createApiEvent({
      method: 'POST', url: '/api/admin/blog', context: admin,
      body: { title: 'Gallery QA', excerpt: 'x', body: 'x', author: 'Tawasul', status: 'PUBLISHED' },
    })) as { id: string }
    created.push(article.id)

    const urls = ['/blogs/a.jpg', '/blogs/b.jpg', '/blogs/c.jpg']
    const rows: Array<{ id: string }> = []
    for (const [index, url] of urls.entries()) {
      rows.push(await prisma.blogImage.create({
        data: { blogPostId: article.id, url, alt: `Alt ${url}`, position: index },
      }))
    }
    await prisma.blogPost.update({
      where: { id: article.id },
      data: { coverImage: urls[0]! },
    })

    const covered = await imagePatchHandler(createApiEvent({
      method: 'PATCH', url: `/api/admin/blog/${article.id}/images/${rows[1]!.id}`,
      context: { ...admin, params: { id: article.id, imageId: rows[1]!.id } },
      body: { isCover: true },
    })) as { coverImage: string; images: Array<{ id: string }> }
    expect(covered.coverImage).toBe(urls[1])
    expect(covered.images[0]?.id).toBe(rows[1]!.id)

    const altUpdated = await imagePatchHandler(createApiEvent({
      method: 'PATCH', url: `/api/admin/blog/${article.id}/images/${rows[2]!.id}`,
      context: { ...admin, params: { id: article.id, imageId: rows[2]!.id } },
      body: { alt: 'Updated description' },
    })) as { images: Array<{ id: string; alt: string | null }> }
    expect(altUpdated.images.find((image) => image.id === rows[2]!.id)?.alt).toBe('Updated description')

    const reordered = await reorderHandler(createApiEvent({
      method: 'PATCH', url: `/api/admin/blog/${article.id}/images/reorder`,
      context: { ...admin, params: { id: article.id } },
      body: { ids: [rows[2]!.id, rows[0]!.id, rows[1]!.id] },
    }))
    expect(reordered).toMatchObject({ coverImage: urls[1] })
    const positions = await prisma.blogImage.findMany({
      where: { blogPostId: article.id },
      orderBy: [{ position: 'asc' }],
      select: { id: true },
    })
    expect(positions.map((image) => image.id)).toEqual([rows[2]!.id, rows[0]!.id, rows[1]!.id])

    const afterDelete = await imageDeleteHandler(createApiEvent({
      method: 'DELETE', url: `/api/admin/blog/${article.id}/images/${rows[1]!.id}`,
      context: { ...admin, params: { id: article.id, imageId: rows[1]!.id } },
    })) as { coverImage: string; imageCount: number }
    expect(afterDelete.coverImage).toBe(urls[2])
    expect(afterDelete.imageCount).toBe(2)
  })
})
