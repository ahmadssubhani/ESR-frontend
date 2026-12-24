import type { Metadata } from 'next'
import FoodieFeedClient from '@/components/user/FoodieFeedClient'
import { buildFeedPosts, DEFAULT_AVATAR, type DbReview } from '@/lib/foodie-feed'
import { NOT_UNDER_REVIEW } from '@/lib/restaurant-visibility'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import type { FeedDiscount, FeedRestaurant, FeedUser } from '@/components/user/feed/types'

export const metadata: Metadata = {
  title: 'Foodie Feed | ESR',
  description: 'Diner reviews of restaurants in Lahore.',
}

type One<T> = T | T[] | null
const one = <T,>(value: One<T>): T | null => (Array.isArray(value) ? value[0] ?? null : value)

type RestaurantRow = { id: string; name: string; city: string | null; area: string | null; cover_url: string | null; category_names: string[] | null }

function offerPercent(offer: { discount_percent: number | null; original_price: number; discounted_price: number }) {
  if (offer.discount_percent && offer.discount_percent > 0) return Math.round(offer.discount_percent)
  return offer.original_price > 0 ? Math.round(100 - (offer.discounted_price / offer.original_price) * 100) : 0
}

/** Foodie Feed. Public; signed-in customers can also write reviews. ESR covers Lahore only. */
export default async function FoodieFeedPage() {
  // Public data is read on the server so visitors see reviewer names; only display name and
  // photo are selected, never email or phone.
  const db = createServiceClient()
  const supabase = await createClient()
  const nowIso = new Date().toISOString()

  const [{ data: { user } }, restaurantsResult, reviewsResult, discountsResult] = await Promise.all([
    supabase.auth.getUser(),
    db.from('restaurants')
      .select('id, name, city, area, cover_url, category_names')
      .eq('is_active', true)
      .or(NOT_UNDER_REVIEW)
      .ilike('city', 'lahore')
      .order('name')
      .limit(2000),
    db.from('reviews')
      .select('id, user_id, comment, rating_overall, created_at, profiles!reviews_user_id_fkey(full_name, image_url), restaurants!inner(id, name, cover_url), offers(name, image_url), review_images(image_url)')
      .eq('is_active', true)
      .eq('restaurants.is_active', true)
      .or(NOT_UNDER_REVIEW, { referencedTable: 'restaurants' })
      .ilike('restaurants.city', 'lahore')
      .order('created_at', { ascending: false })
      .limit(50),
    // Newest live discounts: restaurant offers that ESR has approved (not the ESR default discount).
    db.from('offers')
      .select('id, name, discount_percent, original_price, discounted_price, created_at, restaurants!inner(id, name, city, cover_url, is_active, needs_review)')
      .eq('is_esr_default', false)
      .eq('approval_state', 'approved')
      .eq('status', 'active')
      .eq('is_redeemable', true)
      .eq('is_bumper', false)
      .eq('restaurants.is_active', true)
      .or(NOT_UNDER_REVIEW, { referencedTable: 'restaurants' })
      .ilike('restaurants.city', 'lahore')
      .lte('valid_from', nowIso)
      .gte('valid_till', nowIso)
      .order('created_at', { ascending: false })
      .limit(10),
  ])
  if (restaurantsResult.error) throw restaurantsResult.error
  if (reviewsResult.error) throw reviewsResult.error
  if (discountsResult.error) throw discountsResult.error

  const restaurants: FeedRestaurant[] = ((restaurantsResult.data || []) as RestaurantRow[]).map((row) => ({
    id: row.id, name: row.name, city: row.city, area: row.area, image: row.cover_url, categories: row.category_names || [],
  }))

  const latestDiscounts: FeedDiscount[] = []
  for (const offer of discountsResult.data || []) {
    const restaurant = one(offer.restaurants as One<{ id: string; name: string; city: string | null; cover_url: string | null }>)
    if (!restaurant || latestDiscounts.some((item) => item.restaurantId === restaurant.id) || offerPercent(offer) <= 0) continue
    latestDiscounts.push({
      id: offer.id, name: offer.name, restaurantId: restaurant.id, restaurantName: restaurant.name,
      city: restaurant.city, image: restaurant.cover_url, discountPercent: offerPercent(offer),
    })
    if (latestDiscounts.length === 3) break
  }

  const reviews = ((reviewsResult.data || []) as unknown as (DbReview & { profiles: One<DbReview['profiles']>; restaurants: One<DbReview['restaurants']>; offers: One<DbReview['offers']> })[])
    .map((row) => ({ ...row, profiles: one(row.profiles), restaurants: one(row.restaurants), offers: one(row.offers) }))

  let currentUser: FeedUser | null = null
  if (user) {
    const { data: profile } = await db.from('profiles').select('full_name, image_url').eq('id', user.id).maybeSingle()
    currentUser = { id: user.id, name: profile?.full_name || 'You', avatar: profile?.image_url || DEFAULT_AVATAR }
  }

  return (
    <FoodieFeedClient
      initialPosts={buildFeedPosts(reviews, user?.id)}
      currentUser={currentUser}
      restaurants={restaurants}
      latestDiscounts={latestDiscounts}
    />
  )
}
