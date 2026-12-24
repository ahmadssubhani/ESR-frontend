'use client'

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, PenLine } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { mapReviewToFeedPost, type DbReview } from '@/lib/foodie-feed'
import { readRecentRestaurants, RECENT_RESTAURANTS_EVENT, RECENT_RESTAURANTS_KEY } from '@/lib/recent-restaurants'
import FeedPostCard from '@/components/user/feed/FeedPostCard'
import ReviewComposer from '@/components/user/feed/ReviewComposer'
import type { FeedDiscount, FeedPost, FeedRestaurant, FeedUser } from '@/components/user/feed/types'

interface Props {
  initialPosts: FeedPost[]
  /** null when nobody is signed in: the feed is public, writing a review needs an account. */
  currentUser: FeedUser | null
  /** Visible Lahore restaurants (for the composer, recently viewed and suggestions). */
  restaurants: FeedRestaurant[]
  latestDiscounts: FeedDiscount[]
}

function subscribeToRecent(onChange: () => void) {
  window.addEventListener('storage', onChange)
  window.addEventListener(RECENT_RESTAURANTS_EVENT, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(RECENT_RESTAURANTS_EVENT, onChange)
  }
}
const getRecentSnapshot = () => localStorage.getItem(RECENT_RESTAURANTS_KEY) || '[]'
const getServerRecentSnapshot = () => '[]'

const lower = (values: string[] | undefined) => (values || []).map((value) => value.trim().toLowerCase()).filter(Boolean)

function RestaurantRow({ restaurant, detail }: { restaurant: FeedRestaurant; detail?: React.ReactNode }) {
  return (
    <Link href={`/restaurants/${encodeURIComponent(restaurant.id)}`} className="flex min-h-12 items-center gap-3 rounded-lg text-sm text-[var(--plum)] hover:text-[var(--crimson)]">
      <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-muted)]">
        {restaurant.image && <Image src={restaurant.image} alt="" fill sizes="48px" className="object-cover" />}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-bold">{restaurant.name}</span>
        {detail || <span className="block truncate text-sm text-[var(--muted)]">{[restaurant.area, restaurant.city].filter(Boolean).join(', ') || 'Lahore'}</span>}
      </span>
    </Link>
  )
}

/**
 * Foodie Feed: diners' reviews, newest first. Anyone can read; signed-in customers can write a
 * review (with a photo). No likes or comments. The side panels only show real activity:
 * restaurants this device opened, restaurants similar to those, and the newest live discounts.
 */
export default function FoodieFeedClient({ initialPosts, currentUser, restaurants, latestDiscounts }: Props) {
  const [posts, setPosts] = useState(initialPosts)
  const [composerOpen, setComposerOpen] = useState(false)
  const recentSnapshot = useSyncExternalStore(subscribeToRecent, getRecentSnapshot, getServerRecentSnapshot)

  // Fresh server data after a refresh replaces the list (adjusting state during render).
  const [serverPosts, setServerPosts] = useState(initialPosts)
  if (serverPosts !== initialPosts) {
    setServerPosts(initialPosts)
    setPosts(initialPosts)
  }

  const byId = useMemo(() => new Map(restaurants.map((restaurant) => [restaurant.id, restaurant])), [restaurants])

  const recentlyViewed = useMemo(
    () => readRecentRestaurants(recentSnapshot)
      .map((id) => byId.get(id.replace(/^catalog-/, '')))
      .filter((restaurant): restaurant is FeedRestaurant => Boolean(restaurant))
      .slice(0, 4),
    [recentSnapshot, byId]
  )

  // "For you": restaurants that share a cuisine (or else the area) with ones this diner opened.
  const forYou = useMemo(() => {
    const seen = new Set(recentlyViewed.map((restaurant) => restaurant.id))
    const picks: { restaurant: FeedRestaurant; because: string }[] = []
    for (const viewed of recentlyViewed) {
      const cuisines = lower(viewed.categories)
      const area = viewed.area?.trim().toLowerCase()
      const match = restaurants.find((candidate) => !seen.has(candidate.id) && lower(candidate.categories).some((c) => cuisines.includes(c)))
        || (area ? restaurants.find((candidate) => !seen.has(candidate.id) && candidate.area?.trim().toLowerCase() === area) : undefined)
      if (match) {
        seen.add(match.id)
        picks.push({ restaurant: match, because: viewed.name })
      }
      if (picks.length === 3) break
    }
    return picks
  }, [recentlyViewed, restaurants])

  // New reviews appear without a reload.
  useEffect(() => {
    const supabase = createClient()
    const channel = supabase
      .channel('foodie-feed-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'reviews' }, async (payload) => {
        const row = payload.new as { id?: string; restaurant_id?: string }
        if (!row.id || !row.restaurant_id || !byId.has(row.restaurant_id)) return
        const { data } = await supabase
          .from('reviews')
          .select('id, user_id, comment, rating_overall, created_at, profiles!reviews_user_id_fkey(full_name, image_url), restaurants(id, name, cover_url), offers(name, image_url), review_images(image_url)')
          .eq('id', row.id)
          .eq('is_active', true)
          .maybeSingle()
        const mapped = data ? mapReviewToFeedPost(data as unknown as DbReview, currentUser?.id) : null
        if (!mapped) return
        setPosts((prev) => (prev.some((post) => post.id === mapped.id) ? prev : [mapped, ...prev]))
      })
      .subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [byId, currentUser?.id])

  function openComposer() {
    if (!currentUser) {
      window.location.assign(`/auth/login?role=customer&next=${encodeURIComponent('/user/foodies-feed')}`)
      return
    }
    setComposerOpen(true)
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="pb-1">
        <p className="esr-eyebrow">Good food, shared honestly</p>
        <h1 className="mt-2 text-4xl font-bold sm:text-5xl">Foodie Feed</h1>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(190px,0.8fr)_minmax(0,1.7fr)_minmax(220px,0.95fr)]">
        <aside aria-label="Recently viewed restaurants" className="order-2 space-y-4 lg:order-1">
          <section className="esr-card p-5">
            <h2 className="esr-serif text-xl font-bold">Recently viewed</h2>
            {recentlyViewed.length === 0 ? (
              <p className="mt-3 text-sm leading-6 text-[var(--muted)]">Restaurants you open will appear here, so you can find them again quickly.</p>
            ) : (
              <ul className="mt-4 divide-y divide-[var(--border)]">
                {recentlyViewed.map((restaurant) => <li key={restaurant.id} className="py-2.5 first:pt-0"><RestaurantRow restaurant={restaurant} /></li>)}
              </ul>
            )}
          </section>
        </aside>

        <div className="order-1 min-w-0 space-y-5 lg:order-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <h2 className="esr-eyebrow">Latest from the community</h2>
            <button type="button" onClick={openComposer} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-bold text-[var(--crimson)] hover:underline">
              <PenLine aria-hidden="true" size={16} /> Write a review
            </button>
          </div>

          {posts.length === 0 ? (
            <div className="esr-card p-8 text-center">
              <p className="font-bold text-[var(--plum)]">No reviews yet</p>
              <p className="mt-1 text-sm text-[var(--muted)]">Be the first to share a meal on ESR.</p>
              <button type="button" onClick={openComposer} className="esr-primary-button mt-4 px-5 py-2.5">Write a review</button>
            </div>
          ) : (
            posts.map((post) => <FeedPostCard key={post.id} post={post} />)
          )}
        </div>

        <aside aria-label="Suggestions and discounts" className="order-3 space-y-4">
          <section className="esr-card p-5">
            <h2 className="esr-serif text-xl font-bold">For you</h2>
            {forYou.length === 0 ? (
              <p className="mt-3 text-sm leading-6 text-[var(--muted)]">Open a few restaurants and we&apos;ll suggest similar places here.</p>
            ) : (
              <ul className="mt-4 divide-y divide-[var(--border)]">
                {forYou.map(({ restaurant, because }) => (
                  <li key={restaurant.id} className="py-2.5 first:pt-0">
                    <RestaurantRow restaurant={restaurant} detail={<span className="block truncate text-sm text-[var(--muted)]">Similar to {because}</span>} />
                  </li>
                ))}
              </ul>
            )}
            <Link href="/user/offers" className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--plum)] hover:text-[var(--crimson)]">
              Explore all restaurants <ArrowRight aria-hidden="true" size={16} />
            </Link>
          </section>

          <section className="esr-card p-5">
            <h2 className="esr-serif text-xl font-bold">Latest discounts</h2>
            {latestDiscounts.length === 0 ? (
              <p className="mt-3 text-sm leading-6 text-[var(--muted)]">New discounts from restaurants will appear here.</p>
            ) : (
              <ul className="mt-4 divide-y divide-[var(--border)]">
                {latestDiscounts.map((discount) => (
                  <li key={discount.id} className="py-2.5 first:pt-0">
                    <RestaurantRow
                      restaurant={{ id: discount.restaurantId, name: discount.restaurantName, city: discount.city, image: discount.image }}
                      detail={<span className="block truncate text-sm text-[var(--muted)]">{discount.discountPercent}% off</span>}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      {composerOpen && currentUser && (
        <ReviewComposer
          restaurants={restaurants}
          currentUser={currentUser}
          onClose={() => setComposerOpen(false)}
          onPosted={(post) => {
            setPosts((prev) => [post, ...prev.filter((item) => item.id !== post.id)])
            setComposerOpen(false)
          }}
        />
      )}
    </div>
  )
}
