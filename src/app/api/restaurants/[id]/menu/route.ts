import { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { jsonApi } from '@/lib/api/cors'
import { MENU_ITEM_FIELDS } from '@/lib/menu-items'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function OPTIONS(request: NextRequest) {
  return jsonApi(request, null, { status: 204 })
}

/** Public menu: dishes the restaurant has marked as available, grouped by category order. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // Places from search that are not in ESR yet (non-UUID ids) have no menu.
  if (!UUID_PATTERN.test(id)) return jsonApi(request, [])
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('menu_items')
    .select(MENU_ITEM_FIELDS)
    .eq('restaurant_id', id)
    .eq('available', true)
    .order('category', { ascending: true, nullsFirst: false })
    .order('name', { ascending: true })
  if (error) return jsonApi(request, { error: error.message }, { status: 500 })
  return jsonApi(request, data || [])
}
