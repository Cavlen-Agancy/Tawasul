import { defineEventHandler } from 'h3'
import { requireAdmin } from '~/server/utils/auth'
import { readBlogImageUpload } from '~/server/utils/blog-upload'
import {
  addStagedImage,
  ensureStagingSession,
  replaceStagedImage,
} from '~/server/utils/blog-staging'

/** Uploads one image into the admin's private staging session. */
export default defineEventHandler(async (event) => {
  const user = requireAdmin(event)
  const session = ensureStagingSession(event, user)
  const upload = await readBlogImageUpload(event)
  return upload.replaceImageId
    ? replaceStagedImage(session, upload.replaceImageId, upload)
    : addStagedImage(session, upload)
})
