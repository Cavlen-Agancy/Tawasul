import { defineEventHandler, readBody, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requireAdmin } from '~/server/utils/auth'
import { blogPostPatchSchema, validationMessage } from '~/server/utils/validation'
import { adminBlogPost, blogImagesInclude } from '~/server/utils/blog'

export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, message: 'Article ID is required' })

  const body = await readBody<unknown>(event).catch(() => undefined)
  const parsed = blogPostPatchSchema.safeParse(body)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: validationMessage(parsed.error) })
  }
  const input = parsed.data
  const existing = await prisma.blogPost.findUnique({ where: { id }, include: blogImagesInclude })
  if (!existing) throw createError({ statusCode: 404, message: 'Article not found' })

  const data: Record<string, unknown> = {}
  // Slugs are immutable after creation: editing a title (published or draft)
  // must not break existing URLs, SEO metadata, or sitemap entries. Any
  // client-supplied slug is deliberately ignored.
  if (input.title !== undefined) data.title = input.title.trim()
  if (input.excerpt !== undefined) data.excerpt = input.excerpt.trim()
  if (input.body !== undefined) data.body = input.body.trim()
  if (input.author !== undefined) data.author = input.author.trim()
  if (input.category !== undefined) data.category = input.category?.trim() || null
  if (input.coverImage !== undefined) {
    const requested = input.coverImage?.trim() || null
    if (requested) {
      data.coverImage = requested
    } else {
      // Clearing a cover must not leave an article with gallery images but no
      // selected cover: fall back to the first retained image.
      const fallback = await prisma.blogImage.findFirst({
        where: { blogPostId: id },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: { url: true },
      })
      data.coverImage = fallback?.url ?? null
    }
  }
  if (input.status !== undefined) {
    data.status = input.status
    if (input.status === 'PUBLISHED' && existing.status !== 'PUBLISHED') {
      data.publishedAt = existing.publishedAt ?? new Date()
    }
    if (input.status === 'DRAFT') data.publishedAt = null
  }

  const post = await prisma.blogPost.update({
    where: { id },
    data,
    include: blogImagesInclude,
  })
  return adminBlogPost(post)
})
