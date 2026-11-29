import type { BlogImage, BlogPost, Prisma } from '@prisma/client'
import { readingMinutes } from '~/lib/blog-content'

export type BlogPostWithImages = BlogPost & { images?: BlogImage[] }

export interface ResolvedBlogImage {
  id: string | null
  url: string
  alt: string | null
  position: number
  legacy: boolean
}

/** Prisma `include` used by every blog handler so image data is never partially loaded. */
export const blogImagesInclude = {
  images: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.BlogPostInclude

/**
 * Resolves the gallery plus the selected cover. Existing articles that only
 * have `coverImage` (pre-gallery records) are represented as a synthetic
 * legacy image without creating or rewriting any file.
 */
export function resolveBlogImages(post: BlogPostWithImages): {
  coverImage: string | null
  images: ResolvedBlogImage[]
} {
  const gallery: ResolvedBlogImage[] = (post.images ?? []).map((image) => ({
    id: image.id,
    url: image.url,
    alt: image.alt,
    position: image.position,
    legacy: false,
  }))
  const coverImage = post.coverImage?.trim() || gallery[0]?.url || null
  if (coverImage && !gallery.some((image) => image.url === coverImage)) {
    gallery.unshift({
      id: null,
      url: coverImage,
      alt: post.title,
      position: -1,
      legacy: true,
    })
  }
  gallery.sort((a, b) => {
    if (a.url === coverImage) return -1
    if (b.url === coverImage) return 1
    return a.position - b.position
  })
  return { coverImage, images: gallery }
}

export function publicBlogPost(post: BlogPostWithImages) {
  const { coverImage, images } = resolveBlogImages(post)
  return {
    id: post.id,
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt,
    body: post.body,
    author: post.author,
    category: post.category,
    coverImage,
    images: images.map((image) => ({ url: image.url, alt: image.alt })),
    publishedAt: post.publishedAt?.toISOString() ?? null,
    updatedAt: post.updatedAt.toISOString(),
    readingMinutes: readingMinutes(post.body),
  }
}

export function adminBlogPost(post: BlogPostWithImages) {
  const { coverImage, images } = resolveBlogImages(post)
  return {
    ...publicBlogPost(post),
    coverImage,
    images,
    imageCount: images.length,
    status: post.status,
    createdAt: post.createdAt.toISOString(),
  }
}
