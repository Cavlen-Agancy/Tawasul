import crypto from 'node:crypto'
import { defineEventHandler, readBody, createError, setResponseStatus } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requireAdmin } from '~/server/utils/auth'
import { blogStagedCreateSchema, validationMessage } from '~/server/utils/validation'
import { generateUniqueBlogSlug, isUniqueSlugError } from '~/server/utils/blog-slug'
import { adminBlogPost, blogImagesInclude } from '~/server/utils/blog'
import {
  ensureStagingSession,
  finishStagingSession,
  prepareStagedFiles,
  rollbackPreparedFiles,
} from '~/server/utils/blog-staging'

/**
 * Final step of the new-article wizard. The article and its gallery are
 * written in one transaction; staged originals are copied first so a failed
 * transaction can be retried without re-uploading.
 */
export default defineEventHandler(async (event) => {
  const user = requireAdmin(event)
  const body = await readBody<unknown>(event).catch(() => undefined)
  const parsed = blogStagedCreateSchema.safeParse(body)
  if (!parsed.success) throw createError({ statusCode: 400, message: validationMessage(parsed.error) })
  const input = parsed.data

  const session = ensureStagingSession(event, user)
  if (session.lockedAt && Date.now() - Date.parse(session.lockedAt) < 2 * 60 * 1000) {
    throw createError({ statusCode: 409, message: 'Article creation is already in progress' })
  }
  const cover = session.images.find((image) => image.id === input.coverImageId)
  if (!cover || cover.id !== session.coverId) {
    throw createError({ statusCode: 400, message: 'The selected cover is not a staged image' })
  }

  const articleId = crypto.randomBytes(12).toString('hex')
  const prepared = prepareStagedFiles(session, articleId)
  const coverUrl = prepared.find((entry) => entry.image.id === input.coverImageId)?.url
  if (!coverUrl) {
    rollbackPreparedFiles(prepared, session)
    throw createError({ statusCode: 400, message: 'The selected cover is not a staged image' })
  }

  let lastError: unknown = null
  try {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const slug = await generateUniqueBlogSlug(input.title.trim(), articleId)
      try {
        const created = await prisma.$transaction(async (tx) => {
          await tx.blogPost.create({
            data: {
              id: articleId,
              slug,
              title: input.title.trim(),
              excerpt: input.excerpt.trim(),
              body: input.body.trim(),
              author: input.author.trim(),
              category: input.category?.trim() || null,
              coverImage: coverUrl,
              status: input.status,
              publishedAt: input.status === 'PUBLISHED' ? new Date() : null,
            },
          })
          await tx.blogImage.createMany({
            data: prepared.map((entry, index) => ({
              blogPostId: articleId,
              url: entry.url,
              alt: entry.image.alt,
              position: index,
            })),
          })
          return tx.blogPost.findUniqueOrThrow({ where: { id: articleId }, include: blogImagesInclude })
        })
        finishStagingSession(session)
        setResponseStatus(event, 201)
        return adminBlogPost(created)
      } catch (error) {
        lastError = error
        if (isUniqueSlugError(error)) continue
        throw error
      }
    }
  } catch (error) {
    rollbackPreparedFiles(prepared, session)
    throw error
  }
  rollbackPreparedFiles(prepared, session)
  throw lastError ?? createError({ statusCode: 409, message: 'Could not allocate a unique article URL' })
})
