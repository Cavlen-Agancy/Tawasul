import { prisma } from './prisma'
import { slugifyBlogTitle } from '~/lib/blog-content'

const MAX_SLUG_LENGTH = 100

export function isUniqueSlugError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const code = (error as { code?: unknown }).code
  const target = (error as { meta?: { target?: unknown } }).meta?.target
  return code === 'P2002' && (Array.isArray(target) ? target.includes('slug') : true)
}

function withSuffix(base: string, suffix: number): string {
  const tail = `-${suffix}`
  const limit = MAX_SLUG_LENGTH - tail.length
  return `${base.slice(0, limit).replace(/-+$/g, '')}${tail}`
}

/**
 * Derives a routing-safe, unique slug from trusted article data. Titles that
 * cannot be transliterated fall back to a stable opaque seed; collisions are
 * resolved with deterministic numeric suffixes.
 */
export async function generateUniqueBlogSlug(title: string, fallbackSeed: string): Promise<string> {
  const seed = fallbackSeed.replace(/[^a-z0-9]/g, '').slice(0, 24)
  const base = slugifyBlogTitle(title) || `article-${seed || 'fallback'}`
  let candidate = base
  for (let suffix = 2; ; suffix += 1) {
    const taken = await prisma.blogPost.findUnique({
      where: { slug: candidate },
      select: { id: true },
    })
    if (!taken) return candidate
    candidate = withSuffix(base, suffix)
  }
}
