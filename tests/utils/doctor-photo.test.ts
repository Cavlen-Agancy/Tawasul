import { describe, expect, it, vi } from 'vitest'
import {
  doctorPhotoErrorMessage,
  doctorPhotoViewState,
  warnDoctorPhotoDecodeFailure,
} from '~/lib/doctor-photo'

describe('doctor photo diagnostics', () => {
  it('distinguishes absent, failed, and ready photo states', () => {
    expect(doctorPhotoViewState(null, false)).toBe('absent')
    expect(doctorPhotoViewState('', false)).toBe('absent')
    expect(doctorPhotoViewState('/doctors/example.jpg', false)).toBe('ready')
    expect(doctorPhotoViewState('/doctors/example.jpg', true)).toBe('failed')
  })

  it('sanitizes upload error messages without private data', () => {
    expect(doctorPhotoErrorMessage(new Error('Only valid JPEG, PNG or WebP images are allowed')))
      .toBe('Only valid JPEG, PNG or WebP images are allowed')
    expect(doctorPhotoErrorMessage({ message: '   ' }))
      .toBe('Could not upload the photo. Check the file type and try again.')
    expect(doctorPhotoErrorMessage(undefined))
      .toBe('Could not upload the photo. Check the file type and try again.')
    expect(doctorPhotoErrorMessage(new Error('/secret/path/token=http://x'))).not.toContain('http://x')
  })

  it('logs a generic decode warning without URLs or identifiers', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    warnDoctorPhotoDecodeFailure()
    const message = String(warn.mock.calls[0]?.[0] ?? '')
    expect(message).toContain('could not be decoded')
    expect(message).not.toMatch(/https?:|\/doctors\/|@/)
    warn.mockRestore()
  })
})
