import { describe, expect, it } from 'vitest'
import { absoluteUrl, blogArticleJsonLd, safeJsonLd } from '~/lib/blog-seo'

const article = {
  slug: 'test-article',
  title: 'Test Article',
  excerpt: 'A short summary',
  author: 'Tawasul',
  coverImage: '/blogs/cover.jpg',
  publishedAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
}

describe('blog SEO metadata', () => {
  it('builds absolute canonical and social image URLs', () => {
    expect(absoluteUrl('https://example.test/', '/blog/test-article')).toBe('https://example.test/blog/test-article')
    expect(absoluteUrl('https://example.test', 'https://cdn.test/cover.jpg')).toBe('https://cdn.test/cover.jpg')
    expect(absoluteUrl('https://example.test', '//cdn.test/cover.jpg')).toBe('https://cdn.test/cover.jpg')
    const ld = blogArticleJsonLd(article, 'https://example.test')
    expect(ld['@type']).toBe('BlogPosting')
    expect(ld.url).toBe('https://example.test/blog/test-article')
    expect(ld.image).toBe('https://example.test/blogs/cover.jpg')
    expect(ld.headline).toBe(article.title)
    expect(ld.author).toEqual({ '@type': 'Person', name: 'Tawasul' })
    expect(ld.datePublished).toBe(article.publishedAt)
  })

  it('uses every gallery image with the selected cover first', () => {
    const ld = blogArticleJsonLd({
      ...article,
      images: [
        { url: '/blogs/cover.jpg' },
        { url: '/blogs/second.jpg' },
      ],
    }, 'https://example.test')
    expect(ld.image).toEqual([
      'https://example.test/blogs/cover.jpg',
      'https://example.test/blogs/second.jpg',
    ])
  })

  it('escapes script-breaking characters in JSON-LD', () => {
    expect(safeJsonLd({ title: '</script>' })).not.toContain('</script>')
  })
})
