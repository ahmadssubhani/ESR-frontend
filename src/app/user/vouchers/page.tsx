import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requireUser } from '@/lib/auth/require-user'

export default async function MyDiscountsPage() {
  const supabase = await createClient()
  const user = await requireUser(supabase, '/auth/login?role=customer&next=%2Fuser%2Fvouchers')

  const { data: discounts, error } = await supabase
    .from('user_coupons')
    .select('id, used_at, offers(name, restaurants(name))')
    .eq('user_id', user.id)
    .order('used_at', { ascending: false })
  if (error) throw error

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <header>
        <p className="esr-eyebrow">Your ESR account</p>
        <h1 className="esr-serif mt-2 text-3xl font-semibold text-[var(--plum)]">My discounts</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
          Discounts you have claimed with your ESR account.
        </p>
      </header>

      {discounts.length === 0 ? (
        <div className="esr-card p-6 text-center sm:p-8">
          <h2 className="esr-serif text-xl font-semibold text-[var(--plum)]">No discounts claimed yet</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">Find an offer and claim it to see it here.</p>
          <Link href="/user/offers" className="esr-primary-button mt-5 inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-semibold">
            Explore offers
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {discounts.map((discount) => {
            const offer = Array.isArray(discount.offers) ? discount.offers[0] : discount.offers
            const restaurant = offer && Array.isArray(offer.restaurants) ? offer.restaurants[0] : offer?.restaurants

            return (
              <article key={discount.id} className="esr-card flex flex-wrap items-start justify-between gap-3 p-5">
                <div>
                  <h2 className="font-semibold text-[var(--plum)]">{offer?.name || 'ESR discount'}</h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">{restaurant?.name || 'Restaurant'}</p>
                </div>
                <time dateTime={discount.used_at} className="text-sm text-[var(--muted)]">
                  Claimed {new Date(discount.used_at).toLocaleDateString('en-PK')}
                </time>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
