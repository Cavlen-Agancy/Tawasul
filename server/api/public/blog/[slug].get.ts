import { defineEventHandler, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { publicBlogPost, blogImagesInclude } from '~/server/utils/blog'

export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, 'slug')
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw createError({ statusCode: 404, message: 'Article not found' })
  }
  const post = await prisma.blogPost.findFirst({
    where: { slug, status: 'PUBLISHED' },
    include: blogImagesInclude,
  })
  if (!post) {
    throw createError({ statusCode: 404, message: 'Article not found' })
  }
  return publicBlogPost(post)
})
