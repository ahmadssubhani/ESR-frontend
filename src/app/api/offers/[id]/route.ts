import { NextRequest, NextResponse } from 'next/server'
import { withEmbeddedRestaurantPhoto } from '@/lib/restaurant-photo'
import { createClient, getApiUser } from '@/lib/supabase/server'

// Restaurant owners edit offers through PUT/PATCH /api/workspace/offers/{id}.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)

  const { data: offer, error } = await supabase
    .from('offers')
    .select(`*, restaurants(*, categories(name)), reviews(*, profiles!reviews_user_id_fkey(full_name, image_url), review_images(image_url)), coupons(id, code, active)`)
    .eq('id', id)
    .eq('approval_status', true)
    .eq('status', 'active')
    .single()

  if (error) return NextResponse.json({ error: 'Offer not found' }, { status: 404 })

  // Compute is_redeemable for authenticated user
  let is_redeemable = offer.is_redeemable && !offer.is_bumper
  let can_review = !offer.is_bumper
  if (user && is_redeemable) {
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const { count: todayCount } = await supabase
      .from('user_coupons')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('used_at', twentyFourHoursAgo)

    const { count: offerCount } = await supabase
      .from('user_coupons')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('offer_id', id)
      .gte('used_at', twentyFourHoursAgo)

    if ((todayCount ?? 0) >= 5 || (offerCount ?? 0) > 0) {
      is_redeemable = false
    }

    const { count: reviewCount } = await supabase
      .from('reviews')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('offer_id', id)

    if ((reviewCount ?? 0) > 0) can_review = false
  }

  const ratings = offer.reviews
    .map((r) => r.rating_overall)
    .filter((n): n is number => n != null)
  const avg_rating = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null

  return NextResponse.json({ ...withEmbeddedRestaurantPhoto(offer), is_redeemable, can_review, avg_rating })
}
