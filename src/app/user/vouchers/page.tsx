import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requireUser } from '@/lib/auth/require-user'

/** True when the date is in the past. Evaluated per request on the server. */
function isPast(value: string | null | undefined) {
  return Boolean(value) && new Date(value as string).getTime() < Date.now()
}

const pkr = (value: number | null) => `PKR ${Number(value || 0).toLocaleString('en-PK')}`

export default async function MyDiscountsPage() {
  const supabase = await createClient()
  const user = await requireUser(supabase, '/auth/login?role=customer&next=%2Fuser%2Fvouchers')

  const { data: discounts, error } = await supabase
    .from('user_coupons')
    .select('id, used_at, voucher_code, status, bill_amount, saving_amount, verified_at, discount_percent, minimum_bill, maximum_saving, expires_at, offers(name, valid_till, discount_percent, minimum_bill, maximum_saving, restaurants(name))')
    .eq('user_id', user.id)
    .order('used_at', { ascending: false })
  if (error) throw error

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <header>
        <p className="esr-eyebrow">Your ESR account</p>
        <h1 className="esr-serif mt-2 text-3xl font-semibold text-[var(--plum)]">My discounts</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
          Show the code to the restaurant team before you pay. Staff enter your bill to apply the discount.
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

            // The terms saved when the voucher was claimed; older claims fall back to the offer.
            const percent = discount.discount_percent ?? offer?.discount_percent
            const minimumBill = discount.minimum_bill ?? offer?.minimum_bill
            const maximumSaving = discount.maximum_saving ?? offer?.maximum_saving
            const expired = discount.status === 'expired' ||
              (discount.status !== 'verified' && isPast(discount.expires_at ?? offer?.valid_till))
            const state = discount.status === 'verified' ? 'Used' : expired ? 'Expired' : 'Ready to use'
            const terms = [
              percent ? `${percent}% off` : null,
              minimumBill ? `minimum bill ${pkr(minimumBill)}` : null,
              maximumSaving ? `save up to ${pkr(maximumSaving)}` : null,
            ].filter(Boolean).join(' · ')

            return (
              <article key={discount.id} className="esr-card space-y-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-semibold text-[var(--plum)]">{offer?.name || 'ESR discount'}</h2>
                    <p className="mt-1 text-sm text-[var(--muted)]">{restaurant?.name || 'Restaurant'}{terms ? ` · ${terms}` : ''}</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${state === 'Ready to use' ? 'bg-[var(--crimson)] text-white' : 'bg-[var(--surface-muted)] text-[var(--plum)]'}`}>
                    {state}
                  </span>
                </div>
                {state === 'Ready to use' && discount.voucher_code && (
                  <div className="rounded-xl border border-dashed border-[var(--crimson)] bg-[var(--surface-soft)] p-4 text-center">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">Your code</p>
                    <p className="mt-1 select-all font-mono text-2xl font-bold tracking-wider text-[var(--plum)]">{discount.voucher_code}</p>
                  </div>
                )}
                {state === 'Used' && (
                  <p className="text-sm text-[var(--plum)]">
                    Bill {pkr(discount.bill_amount)} · You saved <strong>{pkr(discount.saving_amount)}</strong> · Paid {pkr(Number(discount.bill_amount || 0) - Number(discount.saving_amount || 0))}
                  </p>
                )}
                <p className="text-xs text-[var(--muted)]">
                  Claimed <time dateTime={discount.used_at}>{new Date(discount.used_at).toLocaleDateString('en-PK')}</time>
                  {discount.verified_at ? <> · Used <time dateTime={discount.verified_at}>{new Date(discount.verified_at).toLocaleDateString('en-PK')}</time></> : null}
                </p>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
