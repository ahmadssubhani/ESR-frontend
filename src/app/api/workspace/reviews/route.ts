import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceApi } from '@/lib/api/workspace-api-auth'
import { parsePaging } from '@/lib/api/query'

/** Reviews of the owner's restaurant with the restaurant's reply, newest first. */
export async function GET(request: NextRequest) {
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const { limit, offset } = parsePaging(new URL(request.url).searchParams, 50)
  const { data, error } = await auth.supabase
    .from('reviews')
    .select('id, restaurant_id, offer_id, comment, rating_overall, rating_taste, rating_ambiance, rating_quality, rating_money_value, tags, is_active, created_at, profiles!reviews_user_id_fkey(full_name, image_url), offers(name), review_images(image_url), review_responses(response, updated_at)')
    .eq('restaurant_id', auth.restaurantId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data || [])
}
