import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { parsePaging, sanitizeSearchTerm } from '@/lib/api/query'
import { NOT_UNDER_REVIEW } from '@/lib/restaurant-visibility'

// Restaurant owners create offers through POST /api/workspace/offers.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { searchParams } = new URL(request.url)
  const { limit, offset } = parsePaging(searchParams)
  const search = sanitizeSearchTerm(searchParams.get('search'))

  let query = supabase
    .from('offers')
    .select(`*, restaurants!inner(id, name, lat, lng, cover_url, logo_url, is_featured, categories(name)), reviews(rating_overall)`)
    .eq('is_esr_default', false)
    .eq('approval_status', true)
    .eq('status', 'active')
    .eq('is_redeemable', true)
    .eq('is_bumper', false)
    .eq('restaurants.is_active', true)
    .or(NOT_UNDER_REVIEW, { referencedTable: 'restaurants' })
    .lte('valid_from', new Date().toISOString())
    .gte('valid_till', new Date().toISOString())

  if (search) {
    // PostgREST cannot OR across an embedded table, so match restaurant names first.
    const { data: matchingRestaurants, error: restaurantError } = await supabase
      .from('restaurants')
      .select('id')
      .eq('is_active', true)
      .or(NOT_UNDER_REVIEW)
      .ilike('name', `%${search}%`)
      .limit(200)
    if (restaurantError) return NextResponse.json({ error: restaurantError.message }, { status: 500 })
    const restaurantIds = (matchingRestaurants || []).map((restaurant) => restaurant.id)
    query = query.or([
      `name.ilike."%${search}%"`,
      ...(restaurantIds.length ? [`restaurant_id.in.(${restaurantIds.join(',')})`] : []),
    ].join(','))
  }

  const { data, error } = await query.range(offset, offset + limit - 1).order('created_at', { ascending: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
