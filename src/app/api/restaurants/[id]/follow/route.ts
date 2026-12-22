import { NextRequest } from 'next/server'
import { jsonApi } from '@/lib/api/cors'
import { createClient, createServiceClient, getApiUser } from '@/lib/supabase/server'
import { importExternalRestaurant, UUID_PATTERN } from '@/lib/discounts-server'

async function getFollowContext(request: NextRequest, restaurantId: string) {
  if (!UUID_PATTERN.test(restaurantId)) {
    return { response: jsonApi(request, { error: 'Invalid restaurant ID.' }, { status: 400 }) }
  }
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return { response: jsonApi(request, { error: 'Unauthorized' }, { status: 401 }) }

  const { data: restaurant, error } = await supabase.from('restaurants').select('id').eq('id', restaurantId).maybeSingle()
  if (error) return { response: jsonApi(request, { error: error.message }, { status: 500 }) }
  if (!restaurant) return { response: jsonApi(request, { error: 'Restaurant not found.' }, { status: 404 }) }
  return { supabase, user }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!UUID_PATTERN.test(id)) {
    const supabase = await createClient()
    const { data: { user } } = await getApiUser(supabase)
    if (!user) return jsonApi(request, { error: 'Unauthorized' }, { status: 401 })
    const { data: restaurant, error: restaurantError } = await supabase.from('restaurants').select('id').eq('fsq_place_id', id).maybeSingle()
    if (restaurantError) return jsonApi(request, { error: restaurantError.message }, { status: 500 })
    if (!restaurant) return jsonApi(request, { following: false })
    const { data, error } = await supabase.from('restaurant_follows').select('user_id').eq('user_id', user.id).eq('restaurant_id', restaurant.id).maybeSingle()
    if (error) return jsonApi(request, { error: error.message }, { status: 500 })
    return jsonApi(request, { following: Boolean(data), restaurant_id: restaurant.id })
  }
  const context = await getFollowContext(request, id)
  if ('response' in context) return context.response

  const { data, error } = await context.supabase
    .from('restaurant_follows')
    .select('user_id')
    .eq('user_id', context.user.id)
    .eq('restaurant_id', id)
    .maybeSingle()
  if (error) return jsonApi(request, { error: error.message }, { status: 500 })
  return jsonApi(request, { following: Boolean(data) })
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (request.method === 'OPTIONS') return jsonApi(request, null, { status: 204 })
  const { id } = await params
  if (!UUID_PATTERN.test(id)) {
    const supabase = await createClient()
    const { data: { user } } = await getApiUser(supabase)
    if (!user) return jsonApi(request, { error: 'Unauthorized' }, { status: 401 })
    const body = await request.json().catch(() => null) as {
      name?: unknown; address?: unknown; city?: unknown; area?: unknown; lat?: unknown; lng?: unknown; category?: unknown
    } | null
    if (typeof body?.name !== 'string' || !body.name.trim()) {
      return jsonApi(request, { error: 'Restaurant details are required to save this place.' }, { status: 400 })
    }
    const imported = await importExternalRestaurant(createServiceClient(), id, body)
    if ('error' in imported) return jsonApi(request, { error: imported.error }, { status: imported.status })
    const restaurantId = imported.id
    const { error } = await supabase.from('restaurant_follows').upsert({
      user_id: user.id,
      restaurant_id: restaurantId,
    }, { onConflict: 'user_id,restaurant_id', ignoreDuplicates: true })
    if (error) return jsonApi(request, { error: error.message }, { status: 500 })
    return jsonApi(request, { following: true, restaurant_id: restaurantId })
  }
  const context = await getFollowContext(request, id)
  if ('response' in context) return context.response

  const { error } = await context.supabase.from('restaurant_follows').upsert({
    user_id: context.user.id,
    restaurant_id: id,
  }, { onConflict: 'user_id,restaurant_id', ignoreDuplicates: true })
  if (error) return jsonApi(request, { error: error.message }, { status: 500 })
  return jsonApi(request, { following: true })
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (request.method === 'OPTIONS') return jsonApi(request, null, { status: 204 })
  const { id } = await params
  const context = await getFollowContext(request, id)
  if ('response' in context) return context.response

  const { error } = await context.supabase
    .from('restaurant_follows')
    .delete()
    .eq('user_id', context.user.id)
    .eq('restaurant_id', id)
  if (error) return jsonApi(request, { error: error.message }, { status: 500 })
  return jsonApi(request, { following: false })
}

export async function OPTIONS(request: NextRequest) {
  return jsonApi(request, null, { status: 204 })
}
