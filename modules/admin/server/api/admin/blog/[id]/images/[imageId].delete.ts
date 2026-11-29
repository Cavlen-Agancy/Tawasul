import { defineEventHandler, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requireAdmin } from '~/server/utils/auth'
import { adminBlogPost, blogImagesInclude } from '~/server/utils/blog'

export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const id = getRouterParam(event, 'id')
  const imageId = getRouterParam(event, 'imageId')
  if (!id || !imageId) throw createError({ statusCode: 400, message: 'Article and image IDs are required' })

  const image = await prisma.blogImage.findFirst({
    where: { id: imageId, blogPostId: id },
    select: { id: true, url: true },
  })
  if (!image) throw createError({ statusCode: 404, message: 'Image not found' })

  const updated = await prisma.$transaction(async (tx) => {
    await tx.blogImage.delete({ where: { id: imageId } })
    const post = await tx.blogPost.findUniqueOrThrow({ where: { id }, select: { coverImage: true } })
    if (post.coverImage === image.url) {
      const next = await tx.blogImage.findFirst({
        where: { blogPostId: id },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: { url: true },
      })
      await tx.blogPost.update({ where: { id }, data: { coverImage: next?.url ?? null } })
    }
    return tx.blogPost.findUniqueOrThrow({ where: { id }, include: blogImagesInclude })
  })
  // The media file is intentionally retained: it may be referenced by another
  // article or reused. Only this article's image relationship is removed.
  return adminBlogPost(updated)
})
