import { defineEventHandler, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { requireAdmin } from '~/server/utils/auth'

export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, message: 'Article ID is required' })
  const existing = await prisma.blogPost.findUnique({ where: { id }, select: { id: true } })
  if (!existing) throw createError({ statusCode: 404, message: 'Article not found' })
  // Deleting an article removes only this row and its gallery relationships.
  // Media files are intentionally retained: they may be shared or referenced elsewhere.
  await prisma.blogPost.delete({ where: { id } })
  return { success: true, id }
})
