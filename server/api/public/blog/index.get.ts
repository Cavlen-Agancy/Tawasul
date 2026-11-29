import { defineEventHandler, getQuery } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { publicBlogPost, blogImagesInclude } from '~/server/utils/blog'
import { positiveInt } from '~/lib/pagination'

/** Public, indexable blog data: published articles only, no private fields. */
export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const requestedPage = positiveInt(query.page, 1)
  const pageSize = Math.min(100, positiveInt(query.pageSize, 100))

  const total = await prisma.blogPost.count({ where: { status: 'PUBLISHED' } })
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const page = Math.min(requestedPage, totalPages)

  const posts = await prisma.blogPost.findMany({
    where: { status: 'PUBLISHED' },
    orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: blogImagesInclude,
  })

  return {
    articles: posts.map(publicBlogPost),
    total,
    page,
    pageSize,
    totalPages,
  }
})
