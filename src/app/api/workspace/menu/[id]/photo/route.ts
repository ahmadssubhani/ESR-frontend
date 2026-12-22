import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceApi } from '@/lib/api/workspace-api-auth'
import { MENU_ITEM_FIELDS } from '@/lib/menu-items'
import { ownStoragePath, readImageUpload, removeStoredFiles, storeImage } from '@/lib/restaurant-images-server'

type Params = { params: Promise<{ id: string }> }

/** Adds or replaces a dish photo (multipart field `file`: JPG, PNG or WebP, max 1 MB). */
export async function POST(request: NextRequest, { params }: Params) {
  const { id } = await params
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const { data: dish } = await auth.db.from('menu_items').select('id, photo_url').eq('id', id).eq('restaurant_id', auth.restaurantId).maybeSingle()
  if (!dish) return NextResponse.json({ error: 'Dish not found.' }, { status: 404 })

  const image = await readImageUpload(request)
  if ('error' in image) return NextResponse.json({ error: image.error }, { status: image.status })
  const stored = await storeImage(auth.db, auth.restaurantId, 'menu', image)
  if ('error' in stored) return NextResponse.json({ error: `The photo could not be uploaded: ${stored.error}` }, { status: 502 })

  const { data, error } = await auth.db
    .from('menu_items')
    .update({ photo_url: stored.url, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('restaurant_id', auth.restaurantId)
    .select(MENU_ITEM_FIELDS)
    .single()
  if (error || !data) {
    await removeStoredFiles(auth.db, [stored.path])
    return NextResponse.json({ error: 'The photo could not be saved.' }, { status: 500 })
  }
  await removeStoredFiles(auth.db, [ownStoragePath(dish.photo_url, auth.restaurantId)])
  return NextResponse.json(data)
}

/** Removes the dish photo. */
export async function DELETE(_: NextRequest, { params }: Params) {
  const { id } = await params
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const { data: dish } = await auth.db.from('menu_items').select('id, photo_url').eq('id', id).eq('restaurant_id', auth.restaurantId).maybeSingle()
  if (!dish) return NextResponse.json({ error: 'Dish not found.' }, { status: 404 })
  const { data, error } = await auth.db
    .from('menu_items')
    .update({ photo_url: null, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('restaurant_id', auth.restaurantId)
    .select(MENU_ITEM_FIELDS)
    .single()
  if (error || !data) return NextResponse.json({ error: 'The photo could not be removed.' }, { status: 500 })
  await removeStoredFiles(auth.db, [ownStoragePath(dish.photo_url, auth.restaurantId)])
  return NextResponse.json(data)
}
