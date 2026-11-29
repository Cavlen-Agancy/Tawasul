export type DoctorPhotoViewState = 'absent' | 'failed' | 'ready'

/**
 * Distinguishes a doctor with no photo from a doctor whose saved photo URL
 * returned bytes the browser could not decode. No private data is involved.
 */
export function doctorPhotoViewState(
  photo: string | null | undefined,
  decodeFailed: boolean,
): DoctorPhotoViewState {
  if (!photo) return 'absent'
  return decodeFailed ? 'failed' : 'ready'
}

/** Generic, sanitized diagnostic: never log URLs, file paths, or identifiers. */
export function warnDoctorPhotoDecodeFailure(): void {
  console.warn('Doctor photo could not be decoded; showing the neutral fallback.')
}

/** Extracts a safe, user-facing message from an upload failure. */
export function doctorPhotoErrorMessage(error: unknown): string {
  const message = (error as { message?: unknown } | null)?.message
  if (typeof message !== 'string' || !message.trim()) {
    return 'Could not upload the photo. Check the file type and try again.'
  }
  return message.trim()
    .replace(/https?:\/\/\S+/gi, '[link]')
    .replace(/(?:\/[A-Za-z0-9._-]+){2,}/g, '[path]')
    .slice(0, 200)
}
