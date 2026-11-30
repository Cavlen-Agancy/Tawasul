import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '~/server/utils/prisma'
import handler from '~/modules/admin/server/api/admin/doctors/[id]/photo.post'
import { createApiEvent } from '../helpers'

const { upload } = vi.hoisted(() => ({
  upload: {
    data: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 1, 2, 3]),
  },
}))

vi.mock('h3', async (importOriginal) => {
  const actual = await importOriginal<typeof import('h3')>()
  return {
    ...actual,
    readMultipartFormData: vi.fn(async () => [{ name: 'file', data: upload.data, type: 'image/jpeg' }]),
  }
})

vi.mock('~/server/utils/prisma', () => ({
  prisma: {
    doctor: { findUnique: vi.fn(async () => ({ userId: 'user-1' })) },
    user: { update: vi.fn(async () => ({})) },
    permission: { findMany: vi.fn(async () => []) },
  },
}))

const admin = { user: { userId: 'admin-1', email: 'admin@test.com', accountType: 'ADMIN' } }
const staff = { user: { userId: 'staff-1', email: 'staff@test.com', accountType: 'STAFF' } }

function uploadEvent(context: Record<string, unknown>) {
  return createApiEvent({
    method: 'POST',
    url: '/api/admin/doctors/doctor-1/photo',
    context: { ...context, params: { id: 'doctor-1' } },
  })
}

describe('admin doctor photo upload', () => {
  beforeEach(() => {
    upload.data = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 1, 2, 3])
    vi.clearAllMocks()
    vi.spyOn(fs, 'mkdirSync').mockImplementation(() => undefined)
    vi.spyOn(fs, 'writeFileSync').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('stores the original bytes and persists the returned URL on the doctor user', async () => {
    const result = await handler(uploadEvent(admin)) as { photoUrl: string }
    expect(result.photoUrl).toMatch(/^\/doctors\/user-1-\d+\.jpg$/)
    expect(fs.writeFileSync).toHaveBeenCalledTimes(1)
    const [filePath, bytes] = vi.mocked(fs.writeFileSync).mock.calls[0]!
    expect(String(filePath)).toContain('/doctors/')
    expect(bytes).toEqual(upload.data)
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { photo: result.photoUrl },
    })
  })

  it('denies DOCTOR before any file or database write', async () => {
    const doctor = { user: { userId: 'doctor-1', email: 'doctor@test.com', accountType: 'DOCTOR' } }
    await expect(handler(uploadEvent(doctor))).rejects.toMatchObject({ statusCode: 403 })
    expect(fs.writeFileSync).not.toHaveBeenCalled()
    expect(prisma.user.update).not.toHaveBeenCalled()
  })

  it('denies STAFF without the DOCTORS permission and allows STAFF with it', async () => {
    vi.mocked(prisma.permission.findMany).mockResolvedValueOnce([])
    await expect(handler(uploadEvent(staff))).rejects.toMatchObject({ statusCode: 403 })
    expect(fs.writeFileSync).not.toHaveBeenCalled()

    vi.mocked(prisma.permission.findMany).mockResolvedValueOnce([{ id: 'p1' }] as never)
    const result = await handler(uploadEvent(staff)) as { photoUrl: string }
    expect(result.photoUrl).toMatch(/^\/doctors\/user-1-\d+\.jpg$/)
    expect(fs.writeFileSync).toHaveBeenCalledTimes(1)
  })

  it('rejects invalid image bytes without writing', async () => {
    upload.data = Buffer.from('not-an-image')
    await expect(handler(uploadEvent(admin))).rejects.toMatchObject({ statusCode: 400 })
    expect(fs.writeFileSync).not.toHaveBeenCalled()
    expect(prisma.user.update).not.toHaveBeenCalled()
  })
})
