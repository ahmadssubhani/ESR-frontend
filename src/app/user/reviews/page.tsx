import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requireUser } from '@/lib/auth/require-user'

export default async function MyReviewsPage() {
  const supabase = await createClient()
  const user = await requireUser(supabase, '/auth/login?role=customer&next=%2Fuser%2Freviews')

  const { data: reviews, error } = await supabase
    .from('reviews')
    .select('id, comment, rating_overall, created_at, is_active, restaurants(name), offers(name)')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
  if (error) throw error

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <header>
        <p className="esr-eyebrow">Your ESR account</p>
        <h1 className="esr-serif mt-2 text-3xl font-semibold text-[var(--plum)]">My reviews</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
          Reviews you have shared with the ESR community.
        </p>
      </header>

      {reviews.length === 0 ? (
        <div className="esr-card p-6 text-center sm:p-8">
          <h2 className="esr-serif text-xl font-semibold text-[var(--plum)]">No reviews yet</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">Visit a restaurant to share your first review.</p>
          <Link href="/user/offers" className="esr-primary-button mt-5 inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-semibold">
            Explore restaurants
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {reviews.map((review) => {
            const restaurant = Array.isArray(review.restaurants) ? review.restaurants[0] : review.restaurants
            const offer = Array.isArray(review.offers) ? review.offers[0] : review.offers
            const rating = review.rating_overall ?? 0

            return (
              <article key={review.id} className="esr-card space-y-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-semibold text-[var(--plum)]">{restaurant?.name || 'Restaurant'}</h2>
                    {offer?.name && <p className="mt-1 text-sm text-[var(--muted)]">{offer.name}</p>}
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-[var(--crimson)]">{rating.toFixed(1)} / 5</p>
                    <time dateTime={review.created_at} className="text-xs text-[var(--muted)]">
                      {new Date(review.created_at).toLocaleDateString('en-PK')}
                    </time>
                  </div>
                </div>
                <p className="text-sm leading-6 text-[var(--plum)]">{review.comment || 'No written comment.'}</p>
                {!review.is_active && (
                  <p className="text-xs font-medium text-[var(--muted)]">This review is not currently published.</p>
                )}
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
