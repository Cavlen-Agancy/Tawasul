import { defineEventHandler, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requireAdmin } from '~/server/utils/auth'
import { adminBlogPost, blogImagesInclude } from '~/server/utils/blog'
import { readBlogImageUpload, removeBlogImageFile, saveBlogImageFile } from '~/server/utils/blog-upload'

/** Upload one gallery image. The original bytes are stored unchanged. */
export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, message: 'Article ID is required' })
  const post = await prisma.blogPost.findUnique({
    where: { id },
    select: { id: true, coverImage: true, title: true },
  })
  if (!post) throw createError({ statusCode: 404, message: 'Article not found' })

  const upload = await readBlogImageUpload(event)
  const replaceTarget = upload.replaceImageId
    ? await prisma.blogImage.findFirst({
      where: { id: upload.replaceImageId, blogPostId: id },
      select: { id: true, url: true, alt: true, position: true },
    })
    : null
  if (upload.replaceImageId && !replaceTarget) {
    throw createError({ statusCode: 404, message: 'Image not found' })
  }

  // A replacement without new alt text keeps the description it replaces.
  const alt = upload.alt ?? replaceTarget?.alt ?? (upload.replaceLegacy ? post.title : null)
  const url = saveBlogImageFile(id, upload.data, upload.ext)

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const last = replaceTarget
        ? null
        : await tx.blogImage.aggregate({
          where: { blogPostId: id },
          _max: { position: true },
        })
      await tx.blogImage.create({
        data: {
          blogPostId: id,
          url,
          alt,
          // A replaced image keeps its gallery slot instead of jumping last.
          position: replaceTarget?.position ?? (last?._max.position ?? -1) + 1,
        },
      })
      if (replaceTarget) {
        await tx.blogImage.delete({ where: { id: replaceTarget.id } })
      }
      const coverImage = !post.coverImage || upload.replaceLegacy || replaceTarget?.url === post.coverImage
        ? url
        : post.coverImage
      return tx.blogPost.update({
        where: { id },
        data: { coverImage },
        include: blogImagesInclude,
      })
    })
    return adminBlogPost(updated)
  } catch (error) {
    // Do not leave a newly written file behind when the row change rolls back.
    removeBlogImageFile(url)
    throw error
  }
})
