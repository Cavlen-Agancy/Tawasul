import { defineEventHandler, readBody, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requireAdmin } from '~/server/utils/auth'
import { blogImageReorderSchema, validationMessage } from '~/server/utils/validation'
import { adminBlogPost, blogImagesInclude } from '~/server/utils/blog'

export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, message: 'Article ID is required' })

  const body = await readBody<unknown>(event).catch(() => undefined)
  const parsed = blogImageReorderSchema.safeParse(body)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: validationMessage(parsed.error) })
  }
  const ids = parsed.data.ids
  if (new Set(ids).size !== ids.length) {
    throw createError({ statusCode: 400, message: 'Image order contains duplicates' })
  }

  const existing = await prisma.blogImage.findMany({
    where: { blogPostId: id },
    select: { id: true },
  })
  if (existing.length === 0) throw createError({ statusCode: 400, message: 'Article has no images' })
  if (ids.length !== existing.length || existing.some((image) => !ids.includes(image.id))) {
    throw createError({ statusCode: 400, message: 'Image order does not match this article' })
  }

  const updated = await prisma.$transaction(async (tx) => {
    for (const [position, imageId] of ids.entries()) {
      await tx.blogImage.update({ where: { id: imageId }, data: { position } })
    }
    return tx.blogPost.findUniqueOrThrow({ where: { id }, include: blogImagesInclude })
  })
  return adminBlogPost(updated)
})
