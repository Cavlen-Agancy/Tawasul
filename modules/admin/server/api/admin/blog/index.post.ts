import crypto from 'node:crypto'
import { defineEventHandler, readBody, createError, setResponseStatus } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requireAdmin } from '~/server/utils/auth'
import { blogPostCreateSchema, validationMessage } from '~/server/utils/validation'
import { generateUniqueBlogSlug, isUniqueSlugError } from '~/server/utils/blog-slug'
import { adminBlogPost } from '~/server/utils/blog'

const MAX_CREATE_ATTEMPTS = 12

export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const body = await readBody<unknown>(event).catch(() => undefined)
  const parsed = blogPostCreateSchema.safeParse(body)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: validationMessage(parsed.error) })
  }
  const input = parsed.data
  const title = input.title.trim()
  const fallbackSeed = crypto.randomBytes(12).toString('hex')

  for (let attempt = 0; attempt < MAX_CREATE_ATTEMPTS; attempt += 1) {
    // The client never supplies the slug; it is derived from trusted title
    // data on the server, with a stable opaque fallback for untranslatable
    // titles and a numeric suffix for collisions.
    const slug = await generateUniqueBlogSlug(title, fallbackSeed)
    try {
      const post = await prisma.blogPost.create({
        data: {
          slug,
          title,
          excerpt: input.excerpt.trim(),
          body: input.body.trim(),
          author: input.author.trim(),
          category: input.category?.trim() || null,
          coverImage: input.coverImage?.trim() || null,
          status: input.status,
          publishedAt: input.status === 'PUBLISHED' ? new Date() : null,
        },
      })
      setResponseStatus(event, 201)
      return adminBlogPost(post)
    } catch (error) {
      if (isUniqueSlugError(error)) continue
      throw error
    }
  }
  throw createError({ statusCode: 409, message: 'Could not allocate a unique article URL' })
})
