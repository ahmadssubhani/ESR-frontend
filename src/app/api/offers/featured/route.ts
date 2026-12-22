import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { NOT_UNDER_REVIEW } from '@/lib/restaurant-visibility'

export async function GET() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('offers')
    .select(`*, restaurants!inner(id, name, lat, lng, cover_url, logo_url, categories(name))`)
    .eq('is_esr_default', false)
    .eq('approval_status', true)
    .eq('status', 'active')
    .eq('is_redeemable', true)
    .eq('restaurants.is_featured', true)
    .eq('restaurants.is_active', true)
    .or(NOT_UNDER_REVIEW, { referencedTable: 'restaurants' })
    .lte('valid_from', new Date().toISOString())
    .gte('valid_till', new Date().toISOString())
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
