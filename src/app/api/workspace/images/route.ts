import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceApi } from '@/lib/api/workspace-api-auth'
import { MAX_RESTAURANT_IMAGES } from '@/lib/image-files'
import { IMAGE_FIELDS, listImages, readImageUpload, removeStoredFiles, storeImage, syncCover } from '@/lib/restaurant-images-server'

/** Photos of the owner's restaurant, cover first in display order. */
export async function GET() {
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const { data, error } = await listImages(auth.db, auth.restaurantId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

/** Adds one photo (multipart field `file`: JPG, PNG or WebP, max 1 MB; at most 5 photos). */
export async function POST(request: NextRequest) {
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response

  const { data: existing, error: listError } = await listImages(auth.db, auth.restaurantId)
  if (listError) return NextResponse.json({ error: listError.message }, { status: 500 })
  if (existing.length >= MAX_RESTAURANT_IMAGES) {
    return NextResponse.json({ error: `You can have up to ${MAX_RESTAURANT_IMAGES} photos. Remove one first.` }, { status: 409 })
  }

  const image = await readImageUpload(request)
  if ('error' in image) return NextResponse.json({ error: image.error }, { status: image.status })
  const stored = await storeImage(auth.db, auth.restaurantId, 'gallery', image)
  if ('error' in stored) return NextResponse.json({ error: `The photo could not be uploaded: ${stored.error}` }, { status: 502 })

  const { data: row, error } = await auth.db
    .from('restaurant_images')
    .insert({
      restaurant_id: auth.restaurantId,
      image_url: stored.url,
      storage_path: stored.path,
      cover: existing.length === 0,
      sort_order: existing.reduce((max, item) => Math.max(max, item.sort_order), -1) + 1,
    })
    .select(IMAGE_FIELDS)
    .single()
  if (error || !row) {
    await removeStoredFiles(auth.db, [stored.path])
    // The database trigger also caps photos at five, which catches two uploads at once.
    const limit = error?.code === '23514' && /at most 5 images/i.test(error.message)
    return NextResponse.json(
      { error: limit ? `You can have up to ${MAX_RESTAURANT_IMAGES} photos. Remove one first.` : 'The photo could not be saved.' },
      { status: limit ? 409 : 500 }
    )
  }

  const synced = await syncCover(auth.db, auth.restaurantId)
  if ('error' in synced) console.error('Could not update the cover photo:', synced.error)
  return NextResponse.json(row, { status: 201 })
}
