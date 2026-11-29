import { defineEventHandler, getQuery } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requireAdmin } from '~/server/utils/auth'
import { adminBlogPost, blogImagesInclude } from '~/server/utils/blog'
import { positiveInt } from '~/lib/pagination'

export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const query = getQuery(event)
  const requestedPage = positiveInt(query.page, 1)
  const pageSize = Math.min(50, positiveInt(query.pageSize, 9))

  const [total, published] = await Promise.all([
    prisma.blogPost.count(),
    prisma.blogPost.count({ where: { status: 'PUBLISHED' } }),
  ])
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const page = Math.min(requestedPage, totalPages)

  const posts = await prisma.blogPost.findMany({
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: blogImagesInclude,
  })

  return {
    articles: posts.map(adminBlogPost),
    total,
    page,
    pageSize,
    totalPages,
    counts: { total, published, drafts: total - published },
  }
})
