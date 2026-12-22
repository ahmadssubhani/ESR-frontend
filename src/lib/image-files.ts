/** Rules for restaurant and dish photos, shared by the browser and the server. */
export const MAX_IMAGE_BYTES = 1024 * 1024
export const MAX_RESTAURANT_IMAGES = 5
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export type ImageType = (typeof IMAGE_TYPES)[number]
export const IMAGE_ACCEPT = IMAGE_TYPES.join(',')

const EXTENSIONS: Record<ImageType, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

export function extensionFor(type: ImageType): string {
  return EXTENSIONS[type]
}

/**
 * The real type of an image from its first bytes, or null if it is not a JPEG, PNG or WebP.
 * The browser-reported type and the file name can be anything, so the server relies on this.
 */
export function detectImageType(bytes: Uint8Array): ImageType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.length >= 8 && png.every((value, index) => bytes[index] === value)) return 'image/png'
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to))
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  return null
}

/** Browser-side check before uploading; returns an error message or null. */
export function imageFileProblem(file: { type: string; size: number }): string | null {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) return 'Use a JPG, PNG or WebP image.'
  if (file.size > MAX_IMAGE_BYTES) return 'Each image must be 1 MB or smaller.'
  if (file.size === 0) return 'This image file is empty.'
  return null
}
