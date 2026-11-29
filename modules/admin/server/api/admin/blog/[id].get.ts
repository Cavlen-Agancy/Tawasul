import { defineEventHandler, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requireAdmin } from '~/server/utils/auth'
import { adminBlogPost, blogImagesInclude } from '~/server/utils/blog'

export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, message: 'Article ID is required' })
  const post = await prisma.blogPost.findUnique({ where: { id }, include: blogImagesInclude })
  if (!post) throw createError({ statusCode: 404, message: 'Article not found' })
  return adminBlogPost(post)
})
