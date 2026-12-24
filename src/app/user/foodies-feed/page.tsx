import type { Metadata } from 'next'
import Link from 'next/link'
import { Avatar } from '@/components/ui/avatar'
import { NOT_UNDER_REVIEW } from '@/lib/restaurant-visibility'
import { createServiceClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: 'Reviews | ESR',
  description: 'The latest diner reviews of restaurants in Lahore.',
}

type One<T> = T | T[] | null

type ReviewRow = {
  id: string
  comment: string | null
  rating_overall: number | null
  created_at: string
  profiles: One<{ full_name: string | null; image_url: string | null }>
  restaurants: One<{ id: string; name: string; area: string | null }>
  review_images: { image_url: string }[] | null
  review_responses: One<{ response: string | null }>
}

const one = <T,>(value: One<T>): T | null => (Array.isArray(value) ? value[0] ?? null : value)
const PK_DATE = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', day: '2-digit', month: 'short', year: 'numeric' })

/** Feed = the latest diner reviews, newest first. Open to everyone; no likes, comments or stories. */
export default async function ReviewsFeedPage() {
  // Server-side read, so visitors who are not signed in also see reviewer names. Only public
  // fields are selected: the reviewer's display name and photo, never email or phone.
  const supabase = createServiceClient()
  const { data, error } = await supabase
    .from('reviews')
    .select('id, comment, rating_overall, created_at, profiles!reviews_user_id_fkey(full_name, image_url), restaurants!inner(id, name, area), review_images(image_url), review_responses(response)')
    .eq('is_active', true)
    .eq('restaurants.is_active', true)
    .or(NOT_UNDER_REVIEW, { referencedTable: 'restaurants' })
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) throw error
  const reviews = (data || []) as unknown as ReviewRow[]

  return (
    <section className="mx-auto max-w-3xl space-y-6" aria-labelledby="feed-title">
      <header>
        <p className="esr-eyebrow">What diners are saying</p>
        <h1 id="feed-title" className="esr-serif mt-2 text-3xl font-semibold text-[var(--plum)]">Latest reviews</h1>
      </header>

      {reviews.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-white p-6 text-center sm:p-8">
          <h2 className="esr-serif text-xl font-semibold text-[var(--plum)]">No reviews yet</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">Open a restaurant, tap Avail discount and review your meal. Your review shows up here.</p>
          <Link href="/user/offers" className="esr-primary-button mt-5 inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-semibold">
            Discover restaurants
          </Link>
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {reviews.map((review) => {
            const profile = one(review.profiles)
            const restaurant = one(review.restaurants)
            const reply = one(review.review_responses)?.response
            const name = profile?.full_name || 'ESR diner'
            const date = new Date(review.created_at)
            return (
              <li key={review.id} className="esr-card space-y-4 rounded-2xl p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <Avatar name={name} src={profile?.image_url} />
                    <div className="min-w-0">
                      <p className="text-base font-bold text-[var(--plum)]">{name}</p>
                      <p className="mt-1 text-sm text-[var(--muted)]">
                        {restaurant ? (
                          <Link href={`/restaurants/${restaurant.id}`} className="font-semibold text-[var(--crimson)] underline-offset-2 hover:underline">
                            {restaurant.name}{restaurant.area ? `, ${restaurant.area}` : ''}
                          </Link>
                        ) : 'Restaurant'}
                        {' · '}
                        <time dateTime={review.created_at}>{Number.isNaN(date.getTime()) ? '' : PK_DATE.format(date)}</time>
                      </p>
                    </div>
                  </div>
                  {review.rating_overall != null && (
                    <div role="img" aria-label={`Rated ${review.rating_overall} out of 5`} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-[var(--surface-muted)] px-3 text-sm font-bold text-[var(--plum)]">
                      <span aria-hidden="true">★</span> {review.rating_overall.toFixed(1)}
                    </div>
                  )}
                </div>
                {review.comment && <p className="text-base leading-[1.6] text-[var(--plum)]">{review.comment}</p>}
                {review.review_images?.length ? (
                  <div className="flex gap-2 overflow-x-auto">
                    {review.review_images.slice(0, 4).map((image) => (
                      // eslint-disable-next-line @next/next/no-img-element -- review photos come from storage
                      <img key={image.image_url} src={image.image_url} alt={`Photo from ${name}'s review`} loading="lazy" className="h-28 w-28 shrink-0 rounded-xl object-cover" />
                    ))}
                  </div>
                ) : null}
                {reply && (
                  <div className="rounded-r-xl border-l-[3px] border-[var(--crimson)] bg-[var(--surface-soft)] p-4">
                    <p className="font-bold text-[var(--plum)]">Restaurant response</p>
                    <p className="mt-1 text-sm leading-6 text-[var(--plum)]">{reply}</p>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
