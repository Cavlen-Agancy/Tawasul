import { afterEach, describe, expect, it } from 'vitest'
import { blogImageExtension, maxBlogImageBytes } from '~/server/utils/blog-upload'

const originalMax = process.env.UPLOAD_MAX_SIZE

afterEach(() => {
  if (originalMax === undefined) delete process.env.UPLOAD_MAX_SIZE
  else process.env.UPLOAD_MAX_SIZE = originalMax
})

describe('blog upload validation', () => {
  it('accepts only supported image signatures', () => {
    expect(blogImageExtension(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]))).toBe('jpg')
    expect(blogImageExtension(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]))).toBe('png')
    expect(blogImageExtension(Buffer.from('RIFF0000WEBPxxxx', 'ascii'))).toBe('webp')
    expect(blogImageExtension(Buffer.from('<svg></svg>'))).toBeNull()
    expect(blogImageExtension(Buffer.from('GIF89a'))).toBeNull()
    expect(blogImageExtension(Buffer.alloc(0))).toBeNull()
  })

  it('reads the configured size limit and falls back safely', () => {
    process.env.UPLOAD_MAX_SIZE = '1024'
    expect(maxBlogImageBytes()).toBe(1024)
    process.env.UPLOAD_MAX_SIZE = 'not-a-number'
    expect(maxBlogImageBytes()).toBe(2097152)
    process.env.UPLOAD_MAX_SIZE = '-1'
    expect(maxBlogImageBytes()).toBe(2097152)
  })
})
