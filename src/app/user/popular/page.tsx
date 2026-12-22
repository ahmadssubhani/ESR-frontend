import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { Star, MapPin } from 'lucide-react'
import { DEMO_RESTAURANTS } from '@/lib/demo-data'
import { restaurantPhotoUrl } from '@/lib/restaurant-photo'

export const dynamic = 'force-dynamic'

export default async function PopularPage() {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true') {
    return (
      <section>
        <p className="esr-eyebrow">Loved by local foodies</p>
        <h1 className="mb-6 mt-2 text-3xl font-bold text-[var(--plum)]">Top rated restaurants</h1>
        <div className="space-y-3">
          {DEMO_RESTAURANTS.slice(0, 4).map((restaurant, index) => (
            <Link
              key={restaurant.id}
              href={`/user/offers?city=${encodeURIComponent(restaurant.city || '')}`}
              className="flex min-h-20 items-center gap-4 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm transition-shadow hover:shadow-md"
            >
              <span className="w-8 shrink-0 text-2xl font-bold text-[var(--muted)]">#{index + 1}</span>
              <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-muted)]">
                {restaurant.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={restaurant.image} alt="" className="h-full w-full object-cover" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold text-[var(--plum)]">{restaurant.name}</span>
                <span className="flex items-center gap-1 text-sm text-[var(--muted)]">
                  <MapPin aria-hidden="true" size={14} /> {restaurant.city}
                </span>
              </span>
              <span className="flex items-center gap-1 rounded-lg bg-[var(--surface-muted)] px-2 py-1 font-bold text-[var(--crimson)]">
                <Star aria-hidden="true" size={15} fill="currentColor" /> {(4.9 - index * 0.1).toFixed(1)}
              </span>
            </Link>
          ))}
        </div>
      </section>
    )
  }

  const supabase = await createClient()
  const { data: restaurants, error } = await supabase
    .from('restaurants')
    .select('id, name, city, area, cover_url, logo_url, google_place_id, category_names, lat, lng, categories(name), reviews(rating_overall, is_active)')
    .eq('is_active', true)
  if (error) throw error

  type Row = {
    id: string
    name: string
    city: string | null
    area: string | null
    cover_url: string | null
    logo_url: string | null
    google_place_id: string | null
    category_names: string[] | null
    lat: number | null
    lng: number | null
    categories: { name: string | null } | { name: string | null }[] | null
    reviews: { rating_overall: number | null; is_active: boolean | null }[] | null
  }
  const ranked = ((restaurants || []) as unknown as Row[])
    .map((restaurant) => {
      const ratings = (restaurant.reviews || [])
        .filter((review) => review.is_active !== false)
        .map((review) => review.rating_overall)
        .filter((rating): rating is number => typeof rating === 'number' && rating > 0)
      const average = ratings.length ? ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length : 0
      const category = Array.isArray(restaurant.categories) ? restaurant.categories[0]?.name : restaurant.categories?.name
      return { ...restaurant, average, count: ratings.length, cuisine: category || restaurant.category_names?.[0] || null }
    })
    .filter((restaurant) => restaurant.count > 0)
    .sort((a, b) => b.average - a.average || b.count - a.count)
    .slice(0, 30)

  return (
    <section>
      <p className="esr-eyebrow">Loved by local foodies</p>
      <h1 className="mb-6 mt-2 text-3xl font-bold text-[var(--plum)]">Top rated restaurants</h1>
      {ranked.length === 0 ? (
        <div className="esr-card p-8 text-center">
          <p className="font-bold text-[var(--plum)]">No rated restaurants yet</p>
          <p className="mt-1 text-sm text-[var(--muted)]">Restaurants appear here once diners review them.</p>
          <Link href="/user/offers" className="esr-primary-button mt-4 inline-flex px-5 py-2.5">Discover restaurants</Link>
        </div>
      ) : (
        <ol className="space-y-3">
          {ranked.map((restaurant, index) => (
            <li key={restaurant.id}>
              <Link
                href={`/user/offers#restaurant/${encodeURIComponent(restaurant.id)}`}
                className="flex min-h-20 items-center gap-4 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm transition-shadow hover:shadow-md"
              >
                <span className="w-8 shrink-0 text-2xl font-bold text-[var(--muted)]">#{index + 1}</span>
                <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-muted)]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- photo service URL */}
                  <img src={restaurantPhotoUrl({ ...restaurant, category: restaurant.cuisine })} alt="" loading="lazy" className="h-full w-full object-cover" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-[var(--plum)]">{restaurant.name}</span>
                  <span className="flex items-center gap-1 truncate text-sm text-[var(--muted)]">
                    <MapPin aria-hidden="true" size={14} />
                    {[restaurant.area, restaurant.city, restaurant.cuisine].filter(Boolean).join(' · ') || 'Pakistan'}
                  </span>
                </span>
                <span
                  className="flex shrink-0 items-center gap-1 rounded-lg bg-[var(--surface-muted)] px-2 py-1 font-bold text-[var(--crimson)]"
                  aria-label={`Rated ${restaurant.average.toFixed(1)} out of 5 from ${restaurant.count} ${restaurant.count === 1 ? 'review' : 'reviews'}`}
                >
                  <Star aria-hidden="true" size={15} fill="currentColor" /> {restaurant.average.toFixed(1)}
                  <span aria-hidden="true" className="text-sm font-medium text-[var(--muted)]">({restaurant.count})</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
