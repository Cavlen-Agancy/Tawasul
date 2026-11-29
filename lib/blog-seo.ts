export interface BlogSeoArticle {
  slug: string
  title: string
  excerpt: string
  author: string
  coverImage: string | null
  images?: Array<{ url: string }>
  publishedAt: string | null
  updatedAt: string | null
}

export function absoluteUrl(base: string, path: string): string {
  // Covers may be absolute (legacy/external) or protocol-relative.
  if (/^https?:\/\//i.test(path)) return path
  if (path.startsWith('//')) return `https:${path}`
  return `${base.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`
}

export function blogArticleJsonLd(article: BlogSeoArticle, baseUrl: string) {
  const url = absoluteUrl(baseUrl, `/blog/${article.slug}`)
  const imageUrls = Array.from(new Set(
    [article.coverImage, ...(article.images ?? []).map((image) => image.url)].filter(Boolean) as string[],
  )).map((image) => absoluteUrl(baseUrl, image))
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: article.title,
    description: article.excerpt,
    author: { '@type': 'Person', name: article.author },
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    url,
    datePublished: article.publishedAt ?? article.updatedAt ?? undefined,
    dateModified: article.updatedAt ?? article.publishedAt ?? undefined,
    image: imageUrls.length === 0 ? undefined : imageUrls.length === 1 ? imageUrls[0] : imageUrls,
  }
}

export function safeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}
