import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { NOT_UNDER_REVIEW } from '@/lib/restaurant-visibility'

export async function GET(_: NextRequest, { params }: { params: Promise<{ restaurantId: string }> }) {
  const { restaurantId } = await params
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('offers')
    .select(`*, restaurants!inner(id, name, cover_url, logo_url, categories(name)), reviews(rating_overall), user_coupons(id)`)
    .eq('is_esr_default', false)
    .eq('restaurant_id', restaurantId)
    .eq('approval_status', true)
    .eq('status', 'active')
    .eq('is_redeemable', true)
    .eq('restaurants.is_active', true)
    .or(NOT_UNDER_REVIEW, { referencedTable: 'restaurants' })
    .lte('valid_from', new Date().toISOString())
    .gte('valid_till', new Date().toISOString())
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
