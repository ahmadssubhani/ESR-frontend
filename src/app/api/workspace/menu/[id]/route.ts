import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceApi } from '@/lib/api/workspace-api-auth'
import { MENU_ITEM_FIELDS, parseMenuItem } from '@/lib/menu-items'

/** Change any dish fields; send only what changes (e.g. `{ "available": false }`). */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const parsed = parseMenuItem(await request.json().catch(() => null), true)
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })
  if (!Object.keys(parsed.item).length) return NextResponse.json({ error: 'Send at least one field to change.' }, { status: 400 })
  const { data, error } = await auth.supabase
    .from('menu_items')
    .update({ ...parsed.item, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('restaurant_id', auth.restaurantId)
    .select(MENU_ITEM_FIELDS)
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  if (!data) return NextResponse.json({ error: 'Dish not found.' }, { status: 404 })
  return NextResponse.json(data)
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const { data, error } = await auth.supabase
    .from('menu_items')
    .delete()
    .eq('id', id)
    .eq('restaurant_id', auth.restaurantId)
    .select('id')
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  if (!data) return NextResponse.json({ error: 'Dish not found.' }, { status: 404 })
  return NextResponse.json({ message: 'Dish deleted.' })
}
