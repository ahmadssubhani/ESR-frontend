import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requireUser } from '@/lib/auth/require-user'
import { hasNoExpiry } from '@/lib/discounts'
import VoucherList, { type VoucherItem } from '@/components/user/VoucherList'

const pkr = (value: number | null) => `PKR ${Number(value || 0).toLocaleString('en-PK')}`
const PK_DATE = new Intl.DateTimeFormat('en-PK', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', year: 'numeric' })

/** Current time for this request (server-rendered per request). */
function currentTimestamp() {
  return Date.now()
}

type Named = { name: string | null } | { name: string | null }[] | null

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null
}

export default async function MyDiscountsPage({ searchParams }: { searchParams: Promise<{ new?: string | string[] }> }) {
  const supabase = await createClient()
  const user = await requireUser(supabase, '/auth/login?role=customer&next=%2Fuser%2Fvouchers')
  const params = await searchParams
  const highlightId = typeof params.new === 'string' && params.new ? params.new : null

  const { data: discounts, error } = await supabase
    .from('user_coupons')
    .select('id, used_at, voucher_code, status, bill_amount, saving_amount, verified_at, discount_percent, minimum_bill, maximum_saving, expires_at, restaurant_id, review_id, restaurants(name), offers(name, valid_till, discount_percent, minimum_bill, maximum_saving, restaurant_id, restaurants(name))')
    .eq('user_id', user.id)
    .order('used_at', { ascending: false })
  if (error) throw error

  const now = currentTimestamp()
  const items: VoucherItem[] = discounts.map((discount) => {
    const offer = one(discount.offers as unknown as { name: string | null; valid_till: string | null; discount_percent: number | null; minimum_bill: number | null; maximum_saving: number | null; restaurant_id: string | null; restaurants: Named } | null)
    const restaurantName = one(discount.restaurants as unknown as Named)?.name || one(offer?.restaurants ?? null)?.name || 'Restaurant'

    // The terms saved when the voucher was claimed; older claims fall back to the offer.
    const percent = discount.discount_percent ?? offer?.discount_percent ?? null
    const minimumBill = discount.minimum_bill ?? offer?.minimum_bill
    const maximumSaving = discount.maximum_saving ?? offer?.maximum_saving
    const expiresAt = discount.expires_at ?? offer?.valid_till ?? null
    const state: VoucherItem['state'] = discount.status === 'verified'
      ? 'verified'
      : discount.status === 'expired' || (expiresAt && !hasNoExpiry(expiresAt) && new Date(expiresAt).getTime() < now)
        ? 'expired'
        : 'awaiting'

    const termsLine = [
      minimumBill ? `Minimum bill ${pkr(minimumBill)}` : null,
      maximumSaving != null ? `Save up to ${pkr(maximumSaving)}` : null,
    ].filter(Boolean).join(' · ')
    const bill = Number(discount.bill_amount || 0)
    const saved = Number(discount.saving_amount || 0)

    return {
      id: discount.id,
      restaurantId: discount.restaurant_id ?? offer?.restaurant_id ?? null,
      restaurantName,
      offerName: offer?.name || 'ESR discount',
      percentLabel: percent != null ? `${Math.round(Number(percent) * 100) / 100}%` : null,
      state,
      code: discount.voucher_code,
      reviewed: Boolean(discount.review_id),
      termsLine,
      validLine: !expiresAt || hasNoExpiry(expiresAt) ? 'No expiry date' : `Valid until ${PK_DATE.format(new Date(expiresAt))}`,
      billLine: state === 'verified' ? `Bill ${pkr(bill)} · You saved ${pkr(saved)} · Paid ${pkr(bill - saved)}` : null,
      claimedOn: PK_DATE.format(new Date(discount.used_at)),
    }
  })

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <header>
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--crimson)]">Your dining savings</p>
        <h1 className="esr-serif mt-2 text-3xl font-semibold text-[var(--plum)]">My discounts &amp; vouchers</h1>
      </header>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-white p-6 text-center sm:p-8">
          <h2 className="esr-serif text-xl font-semibold text-[var(--plum)]">No vouchers yet</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">Open any restaurant, tap Avail discount and review your meal to get a code.</p>
          <Link href="/discover" className="esr-primary-button mt-5 inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-semibold">
            Discover restaurants
          </Link>
        </div>
      ) : (
        <VoucherList items={items} highlightId={highlightId} />
      )}
    </section>
  )
}
