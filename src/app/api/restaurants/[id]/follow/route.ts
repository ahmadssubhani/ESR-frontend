import { NextRequest } from 'next/server'
import { jsonApi } from '@/lib/api/cors'
import { createClient, getApiUser } from '@/lib/supabase/server'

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
