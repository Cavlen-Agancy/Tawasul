import { defineEventHandler, readBody, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requireAdmin } from '~/server/utils/auth'
import { blogImagePatchSchema, validationMessage } from '~/server/utils/validation'
import { adminBlogPost, blogImagesInclude } from '~/server/utils/blog'

export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const id = getRouterParam(event, 'id')
  const imageId = getRouterParam(event, 'imageId')
  if (!id || !imageId) throw createError({ statusCode: 400, message: 'Article and image IDs are required' })

  const body = await readBody<unknown>(event).catch(() => undefined)
  const parsed = blogImagePatchSchema.safeParse(body)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: validationMessage(parsed.error) })
  }
  const image = await prisma.blogImage.findFirst({ where: { id: imageId, blogPostId: id } })
  if (!image) throw createError({ statusCode: 404, message: 'Image not found' })

  const input = parsed.data
  const updated = await prisma.$transaction(async (tx) => {
    if (input.alt !== undefined) {
      await tx.blogImage.update({
        where: { id: imageId },
        data: { alt: input.alt.trim() || null },
      })
    }
    if (input.isCover) {
      await tx.blogPost.update({
        where: { id },
        data: { coverImage: image.url },
      })
    }
    return tx.blogPost.findUniqueOrThrow({ where: { id }, include: blogImagesInclude })
  })
  return adminBlogPost(updated)
})
