import { defineEventHandler, readBody, getRouterParam, createError } from 'h3'
import { requireAdmin } from '~/server/utils/auth'
import { blogImagePatchSchema, validationMessage } from '~/server/utils/validation'
import { ensureStagingSession, patchStagedImage } from '~/server/utils/blog-staging'

export default defineEventHandler(async (event) => {
  const user = requireAdmin(event)
  const imageId = getRouterParam(event, 'imageId')
  if (!imageId) throw createError({ statusCode: 400, message: 'Staged image id is required' })

  const body = await readBody<unknown>(event).catch(() => undefined)
  const parsed = blogImagePatchSchema.safeParse(body)
  if (!parsed.success) throw createError({ statusCode: 400, message: validationMessage(parsed.error) })

  const session = ensureStagingSession(event, user)
  return patchStagedImage(session, imageId, parsed.data)
})
