import 'server-only'
import { createServiceClient } from '@/lib/supabase/server'
import { detectImageType, extensionFor, MAX_IMAGE_BYTES, type ImageType } from '@/lib/image-files'

export const RESTAURANT_IMAGES_BUCKET = 'restaurant-images'
export const IMAGE_FIELDS = 'id, image_url, storage_path, cover, sort_order'

type Db = ReturnType<typeof createServiceClient>
export type CheckedImage = { bytes: Uint8Array; type: ImageType }

/**
 * Reads the single `file` field of a multipart request and checks it is a real JPEG, PNG or WebP
 * of at most 1 MB. The type is taken from the file's bytes, not from its name or the browser.
 */
export async function readImageUpload(request: Request): Promise<CheckedImage | { error: string; status: number }> {
  const form = await request.formData().catch(() => null)
  const file = form?.get('file')
  if (!file || typeof file === 'string') return { error: 'Choose an image to upload.', status: 400 }
  if (file.size === 0) return { error: 'This image file is empty.', status: 400 }
  if (file.size > MAX_IMAGE_BYTES) return { error: 'Each image must be 1 MB or smaller.', status: 413 }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const type = detectImageType(bytes)
  if (!type) return { error: 'Use a JPG, PNG or WebP image.', status: 415 }
  return { bytes, type }
}

/** Uploads to `<restaurantId>/<folder>/<random>.<ext>` and returns the public URL. */
export async function storeImage(db: Db, restaurantId: string, folder: 'gallery' | 'menu', image: CheckedImage) {
  const path = `${restaurantId}/${folder}/${crypto.randomUUID()}.${extensionFor(image.type)}`
  const { error } = await db.storage
    .from(RESTAURANT_IMAGES_BUCKET)
    .upload(path, image.bytes, { contentType: image.type, upsert: false, cacheControl: '31536000' })
  if (error) return { error: error.message }
  const { data } = db.storage.from(RESTAURANT_IMAGES_BUCKET).getPublicUrl(path)
  return { path, url: data.publicUrl }
}

/** The storage path of a public URL in this bucket that belongs to this restaurant, else null. */
export function ownStoragePath(url: string | null | undefined, restaurantId: string): string | null {
  if (!url) return null
  const marker = `/storage/v1/object/public/${RESTAURANT_IMAGES_BUCKET}/`
  const index = url.indexOf(marker)
  if (index === -1) return null
  const path = decodeURIComponent(url.slice(index + marker.length).split('?')[0])
  return path.startsWith(`${restaurantId}/`) ? path : null
}

/** Best-effort removal; a leftover file is harmless, so failures are logged, not returned. */
export async function removeStoredFiles(db: Db, paths: (string | null | undefined)[]) {
  const list = paths.filter((path): path is string => Boolean(path))
  if (!list.length) return
  const { error } = await db.storage.from(RESTAURANT_IMAGES_BUCKET).remove(list)
  if (error) console.error('Could not remove restaurant image files:', error.message)
}

/**
 * Keeps exactly one cover image and copies its URL to restaurants.cover_url, which every public
 * page reads. With no images left, clears cover_url only if it pointed at this restaurant's own
 * uploaded file (a cover set by ESR from elsewhere is left alone).
 */
export async function syncCover(db: Db, restaurantId: string) {
  const { data: images, error } = await db
    .from('restaurant_images')
    .select('id, image_url, cover, sort_order, created_at')
    .eq('restaurant_id', restaurantId)
    .order('sort_order')
    .order('created_at')
  if (error) return { error: error.message }

  const cover = images.find((image) => image.cover) ?? images[0]
  const wrongCovers = images.filter((image) => image.cover !== (image.id === cover?.id)).map((image) => image.id)
  if (wrongCovers.length) {
    const { error: unsetError } = await db.from('restaurant_images').update({ cover: false }).eq('restaurant_id', restaurantId).neq('id', cover?.id ?? '')
    if (unsetError) return { error: unsetError.message }
    if (cover && !cover.cover) {
      const { error: setError } = await db.from('restaurant_images').update({ cover: true }).eq('id', cover.id)
      if (setError) return { error: setError.message }
    }
  }

  const { data: restaurant } = await db.from('restaurants').select('cover_url').eq('id', restaurantId).single()
  const nextCover = cover?.image_url ?? (ownStoragePath(restaurant?.cover_url, restaurantId) ? null : restaurant?.cover_url ?? null)
  if (restaurant && restaurant.cover_url !== nextCover) {
    const { error: coverError } = await db
      .from('restaurants')
      .update({ cover_url: nextCover, updated_at: new Date().toISOString() })
      .eq('id', restaurantId)
    if (coverError) return { error: coverError.message }
  }
  return { coverUrl: nextCover }
}

export async function listImages(db: Db, restaurantId: string) {
  return db.from('restaurant_images').select(IMAGE_FIELDS).eq('restaurant_id', restaurantId).order('sort_order').order('created_at')
}
