// Browser-side image preparation before upload.
// Uploaded photos are stored and served as-is, so a 2 MB phone photo would be
// downloaded at full size by every visitor. Re-encoding in the browser keeps
// the stored file small without adding an image pipeline to the server.

export interface ImageOptimizeOptions {
  /** Longest edge in pixels. */
  maxDimension?: number
  /** Encoder quality, 0–1. */
  quality?: number
}

const DEFAULT_MAX_DIMENSION = 1000
const DEFAULT_QUALITY = 0.82

function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file)
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not decode image'))
    }
    image.src = url
  })
}

function bitmapSize(bitmap: ImageBitmap | HTMLImageElement): { width: number; height: number } {
  if (bitmap instanceof HTMLImageElement) {
    return { width: bitmap.naturalWidth, height: bitmap.naturalHeight }
  }
  return { width: bitmap.width, height: bitmap.height }
}

function extensionFor(type: string): string {
  if (type === 'image/webp') return 'webp'
  if (type === 'image/jpeg') return 'jpg'
  return 'png'
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/**
 * Returns a smaller copy of an image file for upload. Falls back to the
 * original file whenever anything is unsupported, so an upload never fails
 * because of this step.
 */
export async function prepareImageForUpload(
  file: File,
  options: ImageOptimizeOptions = {},
): Promise<File> {
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION
  const quality = options.quality ?? DEFAULT_QUALITY

  if (typeof document === 'undefined' || !file.type.startsWith('image/')) return file
  // Animated GIFs lose their animation on a canvas round trip.
  if (file.type === 'image/gif') return file

  try {
    const bitmap = await loadBitmap(file)
    const { width, height } = bitmapSize(bitmap)
    if (!width || !height) return file

    const scale = Math.min(1, maxDimension / Math.max(width, height))
    const targetWidth = Math.max(1, Math.round(width * scale))
    const targetHeight = Math.max(1, Math.round(height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetWidth
    canvas.height = targetHeight
    const context = canvas.getContext('2d')
    if (!context) return file
    context.drawImage(bitmap as CanvasImageSource, 0, 0, targetWidth, targetHeight)
    if ('close' in bitmap && typeof bitmap.close === 'function') bitmap.close()

    let blob = await encode(canvas, 'image/webp', quality)
    if (!blob || blob.type !== 'image/webp') {
      // Browser cannot encode WebP (older Safari): keep JPEG instead.
      blob = await encode(canvas, 'image/jpeg', quality)
    }
    if (!blob || blob.size >= file.size) return file

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo'
    return new File([blob], `${baseName}.${extensionFor(blob.type)}`, {
      type: blob.type,
      lastModified: Date.now(),
    })
  } catch {
    return file
  }
}
