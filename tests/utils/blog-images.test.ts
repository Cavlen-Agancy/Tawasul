import { describe, expect, it } from 'vitest'
import { adminBlogPost, publicBlogPost, resolveBlogImages } from '~/server/utils/blog'

const base = {
  id: 'post-1',
  slug: 'test-post',
  title: 'Test post',
  excerpt: 'Excerpt',
  body: 'Body text for reading time',
  author: 'Tawasul',
  category: null,
  coverImage: null as string | null,
  status: 'DRAFT' as const,
  publishedAt: null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-02T00:00:00Z'),
}

const image = (id: string, url: string, position: number, alt: string | null = null) => ({
  id,
  blogPostId: 'post-1',
  url,
  alt,
  position,
  createdAt: new Date('2026-01-01T00:00:00Z'),
})

describe('blog image projection', () => {
  it('keeps the selected cover first and preserves gallery order', () => {
    const resolved = resolveBlogImages({
      ...base,
      coverImage: '/blogs/second.png',
      images: [image('one', '/blogs/first.png', 0), image('two', '/blogs/second.png', 1)],
    })
    expect(resolved.coverImage).toBe('/blogs/second.png')
    expect(resolved.images.map((entry) => entry.id)).toEqual(['two', 'one'])
  })

  it('represents a legacy single cover without inventing a database row', () => {
    const resolved = resolveBlogImages({ ...base, coverImage: '/blogs/legacy.jpg', images: [] })
    expect(resolved.coverImage).toBe('/blogs/legacy.jpg')
    expect(resolved.images).toHaveLength(1)
    expect(resolved.images[0]).toMatchObject({ id: null, legacy: true, url: '/blogs/legacy.jpg' })
  })

  it('public projections expose only safe image URLs and fields', () => {
    const post = {
      ...base,
      coverImage: '/blogs/cover.jpg',
      images: [image('one', '/blogs/cover.jpg', 0, 'Cover alt'), image('two', '/blogs/second.jpg', 1)],
    }
    const pub = publicBlogPost(post)
    expect(pub.coverImage).toBe('/blogs/cover.jpg')
    expect(pub.images).toEqual([
      { url: '/blogs/cover.jpg', alt: 'Cover alt' },
      { url: '/blogs/second.jpg', alt: null },
    ])
    expect(pub).not.toHaveProperty('status')
    expect(pub).not.toHaveProperty('createdAt')

    const admin = adminBlogPost(post)
    expect(admin.imageCount).toBe(2)
    expect(admin.images[0]?.id).toBe('one')
    expect(admin.status).toBe('DRAFT')
  })
})
