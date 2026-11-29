import { defineEventHandler, getRouterParam, createError } from 'h3'
import { requireAdmin } from '~/server/utils/auth'
import { deleteStagedImage, ensureStagingSession } from '~/server/utils/blog-staging'

export default defineEventHandler(async (event) => {
  const user = requireAdmin(event)
  const imageId = getRouterParam(event, 'imageId')
  if (!imageId) throw createError({ statusCode: 400, message: 'Staged image id is required' })
  const session = ensureStagingSession(event, user)
  return deleteStagedImage(session, imageId)
})
