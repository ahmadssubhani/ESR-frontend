import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceApi } from '@/lib/api/workspace-api-auth'
import { MENU_ITEM_FIELDS, parseMenuItem } from '@/lib/menu-items'
import { ownStoragePath, removeStoredFiles } from '@/lib/restaurant-images-server'

/** Change any dish fields; send only what changes (e.g. `{ "available": false }`). */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const parsed = parseMenuItem(await request.json().catch(() => null), true)
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })
  if (!Object.keys(parsed.item).length) return NextResponse.json({ error: 'Send at least one field to change.' }, { status: 400 })
  const { data: before } = await auth.db.from('menu_items').select('photo_url').eq('id', id).eq('restaurant_id', auth.restaurantId).maybeSingle()
  const { data, error } = await auth.db
    .from('menu_items')
    .update({ ...parsed.item, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('restaurant_id', auth.restaurantId)
    .select(MENU_ITEM_FIELDS)
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  if (!data) return NextResponse.json({ error: 'Dish not found.' }, { status: 404 })
  // A photo uploaded through ESR that is no longer used is removed from storage.
  if ('photo_url' in parsed.item && before?.photo_url !== data.photo_url) {
    await removeStoredFiles(auth.db, [ownStoragePath(before?.photo_url, auth.restaurantId)])
  }
  return NextResponse.json(data)
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const { data, error } = await auth.db
    .from('menu_items')
    .delete()
    .eq('id', id)
    .eq('restaurant_id', auth.restaurantId)
    .select('id, photo_url')
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  if (!data) return NextResponse.json({ error: 'Dish not found.' }, { status: 404 })
  await removeStoredFiles(auth.db, [ownStoragePath(data.photo_url, auth.restaurantId)])
  return NextResponse.json({ message: 'Dish deleted.' })
}
