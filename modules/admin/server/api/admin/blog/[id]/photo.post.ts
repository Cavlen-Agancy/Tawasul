import { defineEventHandler, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requireAdmin } from '~/server/utils/auth'
import { adminBlogPost, blogImagesInclude } from '~/server/utils/blog'
import { readBlogImageUpload, removeBlogImageFile, saveBlogImageFile } from '~/server/utils/blog-upload'

/**
 * Legacy single-cover endpoint. It now records the upload in the gallery as
 * well, keeping old clients and existing cover URLs working.
 */
export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, message: 'Article ID is required' })
  const post = await prisma.blogPost.findUnique({ where: { id }, select: { id: true } })
  if (!post) throw createError({ statusCode: 404, message: 'Article not found' })

  const upload = await readBlogImageUpload(event)
  const url = saveBlogImageFile(id, upload.data, upload.ext)

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const last = await tx.blogImage.aggregate({
        where: { blogPostId: id },
        _max: { position: true },
      })
      await tx.blogImage.create({
        data: {
          blogPostId: id,
          url,
          alt: upload.alt,
          position: (last._max.position ?? -1) + 1,
        },
      })
      return tx.blogPost.update({
        where: { id },
        data: { coverImage: url },
        include: blogImagesInclude,
      })
    })
    return adminBlogPost(updated)
  } catch (error) {
    removeBlogImageFile(url)
    throw error
  }
})
