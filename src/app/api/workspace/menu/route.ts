import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceApi } from '@/lib/api/workspace-api-auth'
import { MENU_ITEM_FIELDS, parseMenuItem } from '@/lib/menu-items'

/** All dishes of the owner's restaurant, including unavailable ones. */
export async function GET() {
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const { data, error } = await auth.supabase
    .from('menu_items')
    .select(MENU_ITEM_FIELDS)
    .eq('restaurant_id', auth.restaurantId)
    .order('created_at', { ascending: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data || [])
}

export async function POST(request: NextRequest) {
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const parsed = parseMenuItem(await request.json().catch(() => null), false)
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const { item } = parsed
  const { data, error } = await auth.supabase
    .from('menu_items')
    .insert({
      restaurant_id: auth.restaurantId,
      name: item.name!,
      price: item.price!,
      description: item.description ?? null,
      category: item.category ?? null,
      photo_url: item.photo_url ?? null,
      available: item.available ?? true,
    })
    .select(MENU_ITEM_FIELDS)
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json(data, { status: 201 })
}
