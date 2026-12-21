import { NextRequest } from 'next/server'
import { jsonApi } from '@/lib/api/cors'
import { createAdminClient, createClient, getApiUser } from '@/lib/supabase/server'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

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
    const admin = await createAdminClient()
    const restaurantValues = {
      fsq_place_id: id,
      name: body.name.trim(),
      address: typeof body.address === 'string' ? body.address : null,
      city: typeof body.city === 'string' ? body.city : null,
      area: typeof body.area === 'string' ? body.area : '',
      lat: typeof body.lat === 'number' ? body.lat : null,
      lng: typeof body.lng === 'number' ? body.lng : null,
      category_names: typeof body.category === 'string' ? [body.category] : [],
      is_active: true,
      source: 'foursquare',
    }
    const { data: fsqMatch, error: lookupError } = await admin.from('restaurants').select('id').eq('fsq_place_id', id).maybeSingle()
    if (lookupError) return jsonApi(request, { error: lookupError.message }, { status: 500 })
    let restaurantId = fsqMatch?.id
    if (!restaurantId) {
      let nameMatchQuery = admin.from('restaurants').select('id').eq('name', restaurantValues.name).eq('area', restaurantValues.area)
      nameMatchQuery = restaurantValues.city ? nameMatchQuery.eq('city', restaurantValues.city) : nameMatchQuery.is('city', null)
      const { data: nameMatch, error: nameLookupError } = await nameMatchQuery.maybeSingle()
      if (nameLookupError) return jsonApi(request, { error: nameLookupError.message }, { status: 500 })
      if (nameMatch) {
        const { data, error } = await admin.from('restaurants').update(restaurantValues).eq('id', nameMatch.id).select('id').single()
        if (error || !data) return jsonApi(request, { error: error?.message || 'Could not save this restaurant.' }, { status: 500 })
        restaurantId = data.id
      } else {
        const { data, error } = await admin.from('restaurants').insert(restaurantValues).select('id').single()
        if (error || !data) return jsonApi(request, { error: error?.message || 'Could not save this restaurant.' }, { status: 500 })
        restaurantId = data.id
      }
    }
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
