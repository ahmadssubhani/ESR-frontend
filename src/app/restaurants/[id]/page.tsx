import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import PublicRestaurantClient from './PublicRestaurantClient'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { hiddenReason, isPubliclyVisible } from '@/lib/restaurant-visibility'
import { canUseWorkspace } from '@/lib/workspace-roles'
import { MENU_ITEM_FIELDS } from '@/lib/menu-items'

type Params = { params: Promise<{ id: string }> }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const RESTAURANT_FIELDS =
  'id, name, description, address, city, area, country, phone_number, email, website, opening_hours, average_spend, amenities, category_names, tags, restaurant_type, lat, lng, cover_url, image_url, logo_url, is_active, needs_review, categories(name), restaurant_images(id, image_url, cover, sort_order)'

/** The restaurant and who is looking at it. Cached per request (metadata + page). */
const loadRestaurant = cache(async (id: string) => {
  if (!UUID.test(id)) return null
  const db = createServiceClient()
  const { data: restaurant } = await db.from('restaurants').select(RESTAURANT_FIELDS).eq('id', id).maybeSingle()
  if (!restaurant) return null

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: profile } = user
    ? await supabase.from('profiles').select('role, restaurant_id, status').eq('id', user.id).maybeSingle()
    : { data: null }
  const isOwner = canUseWorkspace(profile) && profile.restaurant_id === id
  const isAdmin = profile?.role === 'admin'
  const visible = isPubliclyVisible(restaurant)
  // Hidden restaurants (paused by the owner or under ESR review) do not exist for diners.
  if (!visible && !isOwner && !isAdmin) return null
  return { restaurant, user, profile, visible, isOwner, isAdmin }
})

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params
  const loaded = await loadRestaurant(id)
  if (!loaded) return { title: 'Restaurant not found · ESR' }
  const { restaurant, visible } = loaded
  return {
    title: `${restaurant.name} · ESR`,
    description: restaurant.description?.slice(0, 160) || `Offers, menu and diner reviews for ${restaurant.name} on ESR.`,
    robots: visible ? undefined : { index: false, follow: false },
    openGraph: restaurant.cover_url ? { images: [restaurant.cover_url] } : undefined,
  }
}

/** Request time (kept out of render for the React purity lint). */
function currentTimestamp() {
  return Date.now()
}

export default async function PublicRestaurantPage({ params }: Params) {
  const { id } = await params
  const loaded = await loadRestaurant(id)
  if (!loaded) notFound()
  const { restaurant, user, profile, visible, isOwner, isAdmin } = loaded
  const db = createServiceClient()
  const now = new Date().toISOString()

  const [offers, menu, reviews, claims] = await Promise.all([
    // The same offers diners can claim: approved, active, redeemable and within their dates.
    db
      .from('offers')
      .select('id, restaurant_id, name, description, original_price, discounted_price, minimum_bill, maximum_saving, image_url, valid_from, valid_till')
      .eq('restaurant_id', id)
      .eq('approval_state', 'approved')
      .eq('status', 'active')
      .eq('is_redeemable', true)
      .lte('valid_from', now)
      .gte('valid_till', now)
      .order('created_at', { ascending: false }),
    db
      .from('menu_items')
      .select(MENU_ITEM_FIELDS)
      .eq('restaurant_id', id)
      .eq('available', true)
      .order('category', { ascending: true, nullsFirst: false })
      .order('name', { ascending: true }),
    db
      .from('reviews')
      .select('id, rating_overall, comment, created_at, profiles!reviews_user_id_fkey(full_name, image_url), offers(name), review_images(image_url), review_responses(response)')
      .eq('restaurant_id', id)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(200),
    user && !isOwner
      ? db.from('user_coupons').select('offer_id').eq('user_id', user.id).gte('used_at', new Date(currentTimestamp() - 86400000).toISOString())
      : Promise.resolve({ data: [] as { offer_id: string }[], error: null }),
  ])
  const loadError = offers.error || menu.error || reviews.error
  if (loadError) throw new Error(`Restaurant page could not be loaded: ${loadError.message}`)

  type ReviewRow = {
    id: string
    rating_overall: number | null
    comment: string | null
    created_at: string
    profiles: { full_name: string | null; image_url: string | null } | null
    offers: { name: string } | null
    review_images: { image_url: string }[]
    review_responses: { response: string } | { response: string }[] | null
  }
  const reviewList = ((reviews.data || []) as unknown as ReviewRow[]).map(({ review_responses, ...review }) => {
    const reply = Array.isArray(review_responses) ? review_responses[0] : review_responses
    return { ...review, restaurant_response: reply?.response || null }
  })

  const photos = [...(restaurant.restaurant_images || [])].sort((a, b) => Number(b.cover) - Number(a.cover) || a.sort_order - b.sort_order)
  const previewNotice = visible
    ? null
    : isOwner
      ? hiddenReason(restaurant)
      : 'Diners cannot see this restaurant: ' + (restaurant.needs_review ? 'it is under ESR review.' : 'the owner has paused it.')

  return (
    <PublicRestaurantClient
      restaurant={{ ...restaurant, restaurant_images: photos }}
      offers={(offers.data || []).map((offer) => ({ ...offer, restaurants: null }))}
      menu={menu.data || []}
      reviews={reviewList}
      userId={user && profile && !isOwner && !isAdmin ? user.id : null}
      claimedOfferIds={(claims.data || []).map((row) => row.offer_id)}
      previewNotice={previewNotice}
    />
  )
}
