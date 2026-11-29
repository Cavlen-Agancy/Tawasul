import { defineEventHandler } from 'h3'
import { requireAdmin } from '~/server/utils/auth'
import { ensureStagingSession, stagedState } from '~/server/utils/blog-staging'

export default defineEventHandler(async (event) => {
  const user = requireAdmin(event)
  return stagedState(ensureStagingSession(event, user))
})
