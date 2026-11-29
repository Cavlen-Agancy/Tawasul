import { defineEventHandler, readBody, createError } from 'h3'
import { requireAdmin } from '~/server/utils/auth'
import { blogImageReorderSchema, validationMessage } from '~/server/utils/validation'
import { ensureStagingSession, reorderStagedImages } from '~/server/utils/blog-staging'

export default defineEventHandler(async (event) => {
  const user = requireAdmin(event)
  const body = await readBody<unknown>(event).catch(() => undefined)
  const parsed = blogImageReorderSchema.safeParse(body)
  if (!parsed.success) throw createError({ statusCode: 400, message: validationMessage(parsed.error) })
  const session = ensureStagingSession(event, user)
  return reorderStagedImages(session, parsed.data.ids)
})
