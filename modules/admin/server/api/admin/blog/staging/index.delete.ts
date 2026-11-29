import { defineEventHandler, deleteCookie } from 'h3'
import { requireAdmin } from '~/server/utils/auth'
import { discardStagingSession, ensureStagingSession } from '~/server/utils/blog-staging'

export default defineEventHandler(async (event) => {
  const user = requireAdmin(event)
  const session = ensureStagingSession(event, user)
  discardStagingSession(session)
  deleteCookie(event, 'blog_staging', { path: '/' })
  return { success: true }
})
