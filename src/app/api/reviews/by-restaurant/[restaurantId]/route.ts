import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'

export async function GET(_: NextRequest, { params }: { params: Promise<{ restaurantId: string }> }) {
  const { restaurantId } = await params
  // Public reviews: read on the server so signed-out visitors see reviewer names too. Only the
  // reviewer's display name and photo are returned.
  const supabase = createServiceClient()
  const { data, error } = await supabase
    .from('reviews')
    .select(`id, restaurant_id, offer_id, comment, rating_overall, rating_taste, rating_ambiance, rating_quality, rating_money_value, tags, created_at, profiles!reviews_user_id_fkey(full_name, image_url), offers(name), review_images(image_url), review_responses(response, updated_at)`)
    .eq('restaurant_id', restaurantId)
    .eq('is_active', true)
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
