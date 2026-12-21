import { NextResponse } from 'next/server'
import { createClient, getApiUser } from '@/lib/supabase/server'

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const [restaurants, offers] = await Promise.all([
    supabase.from('restaurant_follows').select('restaurant_id, created_at, restaurants(id, name, city, area, address, cover_url, logo_url, categories(name))').eq('user_id', user.id).order('created_at', { ascending: false }),
    supabase.from('user_offers').select('id, offer_id, created_at, offers(id, name, discounted_price, original_price, image_url, restaurants(id, name, cover_url, logo_url, categories(name)))').eq('user_id', user.id).order('created_at', { ascending: false }),
  ])
  if (restaurants.error) return NextResponse.json({ error: restaurants.error.message }, { status: 500 })
  if (offers.error) return NextResponse.json({ error: offers.error.message }, { status: 500 })
  return NextResponse.json({ restaurants: restaurants.data || [], offers: offers.data || [] })
}
