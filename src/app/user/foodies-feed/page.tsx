import type { Metadata } from 'next'
import FoodieFeedClient from '@/components/user/FoodieFeedClient'
import { DEMO_DISCOUNTS, DEMO_POSTS, DEMO_RESTAURANTS, DEMO_USER } from '@/lib/demo-data'
import { createClient } from '@/lib/supabase/server'
import { requireUser } from '@/lib/auth/require-user'
import {
  DEFAULT_AVATAR,
  buildFeedPosts,
  mapDbStory,
  storiesFromReviewPhotos,
} from '@/lib/foodie-feed'
import { loadFoodieFeedReviews, loadFoodieFeedStories } from '@/lib/load-foodie-feed'
import type { FeedDiscount, FeedRestaurant, FeedStory } from '@/components/user/feed/types'
import { restaurantPhotoUrl } from '@/lib/restaurant-photo'

const RESTAURANT_FIELDS = 'id, name, city, area, cover_url, google_place_id, category_names, lat, lng'

type RestaurantRow = {
  id: string
  name: string
  city: string | null
  area: string | null
  cover_url: string | null
  google_place_id: string | null
  category_names: string[] | null
  lat: number | null
  lng: number | null
}

function toFeedRestaurant(row: RestaurantRow): FeedRestaurant {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    area: row.area,
    image: restaurantPhotoUrl({ ...row, category: row.category_names?.[0] }),
  }
}

function offerPercent(offer: { discount_percent: number | null; original_price: number; discounted_price: number }) {
  if (offer.discount_percent && offer.discount_percent > 0) return Math.round(offer.discount_percent)
  return offer.original_price > 0 ? Math.round(100 - (offer.discounted_price / offer.original_price) * 100) : 0
}

export const metadata: Metadata = {
  title: 'Foodie Feed | ESR',
  description: 'Read diner reviews from food lovers around Pakistan.',
}

export default async function FoodieFeedPage() {
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
  if (demoMode) {
    return (
      <FoodieFeedClient
        initialStories={[]}
        initialPosts={DEMO_POSTS}
        currentUser={DEMO_USER}
        restaurants={DEMO_RESTAURANTS}
        forYou={DEMO_RESTAURANTS}
        latestDiscounts={DEMO_DISCOUNTS}
        demoMode
      />
    )
  }

  const supabase = await createClient()
  const user = await requireUser(supabase, '/auth/login?role=customer&next=%2Fuser%2Ffoodies-feed')

  const nowIso = new Date().toISOString()
  const [profileResult, restaurantsResult, reviewRows, storyRows, discountResult] = await Promise.all([
    supabase.from('profiles').select('full_name, image_url').eq('id', user.id).maybeSingle(),
    supabase
      .from('restaurants')
      .select(RESTAURANT_FIELDS)
      .eq('is_active', true)
      .order('name')
      .limit(200),
    loadFoodieFeedReviews(),
    loadFoodieFeedStories(),
    supabase
      .from('offers')
      .select(`id, name, discount_percent, original_price, discounted_price, created_at, restaurants!inner(${RESTAURANT_FIELDS}, is_active)`)
      .eq('approval_status', true)
      .eq('is_redeemable', true)
      .eq('is_bumper', false)
      .eq('status', 'active')
      .eq('restaurants.is_active', true)
      .lte('valid_from', nowIso)
      .gte('valid_till', nowIso)
      .order('created_at', { ascending: false })
      .limit(30),
  ])
  if (profileResult.error) throw profileResult.error
  if (restaurantsResult.error) throw restaurantsResult.error
  if (discountResult.error) throw discountResult.error

  const restaurants = (restaurantsResult.data || []).map(toFeedRestaurant)

  // One entry per restaurant (its best live offer), newest restaurants first.
  const latestDiscounts: FeedDiscount[] = []
  const embeddedRestaurant = (row: { restaurants: unknown }) =>
    (Array.isArray(row.restaurants) ? row.restaurants[0] : row.restaurants) as RestaurantRow | null
  for (const offer of discountResult.data || []) {
    const restaurant = embeddedRestaurant(offer)
    if (!restaurant || latestDiscounts.some((item) => item.restaurantId === restaurant.id)) continue
    const best = (discountResult.data || [])
      .filter((row) => embeddedRestaurant(row)?.id === restaurant.id)
      .reduce((top, row) => (offerPercent(row) > offerPercent(top) ? row : top), offer)
    if (offerPercent(best) <= 0) continue
    latestDiscounts.push({
      id: best.id,
      name: best.name,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      city: restaurant.city,
      image: restaurantPhotoUrl({ ...restaurant, category: restaurant.category_names?.[0] }),
      discountPercent: offerPercent(best),
    })
    if (latestDiscounts.length === 3) break
  }

  // "For you": restaurants the community is talking about that this diner has not reviewed yet,
  // then partner restaurants with live discounts, then the rest of the catalogue.
  const reviewedByMe = new Set(
    reviewRows.filter((row) => row.user_id === user.id).map((row) => row.restaurants?.id).filter(Boolean)
  )
  const buzz = new Map<string, number>()
  for (const row of reviewRows) {
    const id = row.restaurants?.id
    if (id && !reviewedByMe.has(id)) buzz.set(id, (buzz.get(id) || 0) + 1 + (row.rating_overall || 0) / 5)
  }
  const restaurantById = new Map(restaurants.map((restaurant) => [restaurant.id, restaurant]))
  const forYouIds = [
    ...[...buzz.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id),
    ...latestDiscounts.map((discount) => discount.restaurantId),
    ...restaurants.map((restaurant) => restaurant.id),
  ]
  const forYou: FeedRestaurant[] = []
  for (const id of new Set(forYouIds)) {
    const restaurant = restaurantById.get(id)
    if (restaurant && !reviewedByMe.has(id)) forYou.push(restaurant)
    if (forYou.length === 6) break
  }

  const postedStories = storyRows.map(mapDbStory)
  const initialStories: FeedStory[] = [
    ...postedStories,
    ...storiesFromReviewPhotos(reviewRows).filter(
      (story) => !postedStories.some((posted) => posted.userId === story.userId)
    ),
  ]
  const initialPosts = buildFeedPosts(reviewRows, user.id)
  const currentUser = {
    id: user.id,
    name: profileResult.data?.full_name || 'You',
    avatar: profileResult.data?.image_url || DEFAULT_AVATAR,
  }

  return (
    <FoodieFeedClient
      initialStories={initialStories}
      initialPosts={initialPosts}
      currentUser={currentUser}
      restaurants={restaurants}
      forYou={forYou}
      latestDiscounts={latestDiscounts}
      demoMode={demoMode}
    />
  )
}
