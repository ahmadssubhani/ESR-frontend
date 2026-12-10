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
import type { FeedStory } from '@/components/user/feed/types'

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
        latestDiscounts={DEMO_DISCOUNTS}
        demoMode
      />
    )
  }

  const supabase = await createClient()
  const user = await requireUser(supabase, '/auth/login?role=customer&next=%2Fuser%2Ffoodies-feed')

  const [profileResult, restaurantsResult, reviewRows, storyRows] = await Promise.all([
    supabase.from('profiles').select('full_name, image_url').eq('id', user.id).maybeSingle(),
    supabase
      .from('restaurants')
      .select('id, name, city, cover_url')
      .eq('is_active', true)
      .order('name')
      .limit(100),
    loadFoodieFeedReviews(),
    loadFoodieFeedStories(),
  ])
  if (profileResult.error) throw profileResult.error
  if (restaurantsResult.error) throw restaurantsResult.error

  const liveRestaurants = restaurantsResult.data || []
  const { data: discountRows, error: discountError } = await supabase
    .from('offers')
    .select('id, name, restaurant_id, original_price, discounted_price')
    .eq('approval_status', true)
    .eq('is_redeemable', true)
    .eq('is_bumper', false)
    .lte('valid_from', new Date().toISOString())
    .gte('valid_till', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(10)
  if (discountError) throw discountError

  const restaurants = liveRestaurants.map((restaurant) => ({
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    image: restaurant.cover_url,
  }))
  const latestDiscounts = (discountRows || [])
    .map((offer) => {
      const restaurant = liveRestaurants.find((item) => item.id === offer.restaurant_id)
      if (!restaurant) return null
      return {
        id: offer.id,
        name: offer.name,
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        city: restaurant.city,
        image: restaurant.cover_url,
        discountPercent:
          offer.original_price > 0
            ? Math.ceil(100 - (offer.discounted_price / offer.original_price) * 100)
            : 0,
      }
    })
    .filter((offer) => offer !== null)
    .slice(0, 3)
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
      latestDiscounts={latestDiscounts}
      demoMode={demoMode}
    />
  )
}
