'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, Clock3, Copy, Star } from 'lucide-react'
import { FALLBACK_RULES, DEFAULT_OFFER_NAME, percentRangeLabel, type DiscountRules } from '@/lib/discounts'

/** A restaurant's own approved, live offer as the page receives it. */
export type DiscountOffer = {
  id: string
  name: string
  description: string | null
  original_price: number
  discounted_price: number
  discount_percent?: number | null
  minimum_bill?: number | null
  maximum_saving?: number | null
  valid_from: string
  valid_till: string
}

export type DiscountPlace = {
  id: string
  name: string
  address?: string | null
  city?: string | null
  area?: string | null
  lat: number | null
  lng: number | null
  category?: string
}

type Coupon = {
  voucher_code: string | null
  discount_percent: number | null
  minimum_bill: number | null
  maximum_saving: number | null
  expires_at: string | null
  offer_id: string
  offer_name: string | null
  is_default: boolean
}

export type NewReview = { id: string; rating_overall: number | null; comment: string | null; created_at: string }

type Props = {
  restaurant: DiscountPlace
  offers: DiscountOffer[]
  userId: string | null
  /** Called with the review that unlocked a coupon, so the page can list it. */
  onReviewAdded?: (review: NewReview) => void
}

const PK_TIME = new Intl.DateTimeFormat('en-PK', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit' })
const PK_DATE_TIME = new Intl.DateTimeFormat('en-PK', { timeZone: 'Asia/Karachi', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const DEFAULT_CARD_ID = 'esr-default'

function pkr(value: number) {
  return `PKR ${Number(value).toLocaleString('en-PK')}`
}

function readableDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value.slice(0, 10) : date.toISOString().slice(0, 10)
}

function offerPercent(offer: DiscountOffer) {
  if (offer.discount_percent != null) return Math.round(Number(offer.discount_percent))
  return offer.original_price > 0 ? Math.round(100 - (offer.discounted_price / offer.original_price) * 100) : 0
}

function minutesLeft(expiresAt: string | null, now: number) {
  if (!expiresAt) return null
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 60_000))
}

/**
 * Offers at a restaurant and "Avail discount": write a review of the visit, get a coupon.
 * Restaurants without their own approved offer get the ESR default discount (a random
 * percentage off the total bill, used within the hour). One coupon per restaurant per 24 hours.
 */
export default function RestaurantDiscounts({ restaurant, offers, userId, onReviewAdded }: Props) {
  const [rules, setRules] = useState<DiscountRules>(FALLBACK_RULES)
  const [coupon, setCoupon] = useState<Coupon | null>(null)
  const [nextAt, setNextAt] = useState<string | null>(null)
  const [openCard, setOpenCard] = useState<string | null>(null)
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [announcement, setAnnouncement] = useState('')
  const [copied, setCopied] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const panelRef = useRef<HTMLDivElement>(null)

  const loadStatus = useCallback(async () => {
    try {
      const response = await fetch(`/api/coupons/claim?restaurant_id=${encodeURIComponent(restaurant.id)}`)
      const data = await response.json().catch(() => ({}))
      if (!response.ok) return
      if (data.rules) setRules(data.rules as DiscountRules)
      setCoupon((data.active as Coupon | null) ?? null)
      setNextAt((data.next_available_at as string | null) ?? null)
    } catch (loadError) {
      console.error('Could not load discount status:', loadError)
    }
  }, [restaurant.id])

  useEffect(() => {
    const timer = window.setTimeout(() => void loadStatus(), 0)
    return () => window.clearTimeout(timer)
  }, [loadStatus, userId])

  // Keeps the "minutes left" and the waiting time current.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 20_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (openCard) panelRef.current?.focus()
  }, [openCard])

  const couponLeft = coupon ? minutesLeft(coupon.expires_at, now) : null
  const couponExpired = coupon?.expires_at ? new Date(coupon.expires_at).getTime() <= now : false
  const waiting = nextAt && new Date(nextAt).getTime() > now ? nextAt : null
  const range = percentRangeLabel(rules)

  function startAvail(cardId: string) {
    setError('')
    if (!userId) {
      window.location.assign(`/auth/login?role=customer&next=${encodeURIComponent(window.location.pathname)}`)
      return
    }
    if (openCard === cardId) {
      setOpenCard(null)
      return
    }
    setRating(0)
    setComment('')
    setOpenCard(cardId)
  }

  async function submit(event: FormEvent<HTMLFormElement>, offerId: string | null) {
    event.preventDefault()
    if (!rating) {
      setError('Choose a star rating.')
      return
    }
    if (comment.trim().length < 10) {
      setError('Write at least a sentence about the food you had.')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const response = await fetch('/api/coupons/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurant_id: restaurant.id,
          offer_id: offerId,
          place: { name: restaurant.name, address: restaurant.address, city: restaurant.city, area: restaurant.area, lat: restaurant.lat, lng: restaurant.lng, category: restaurant.category },
          review: { rating_overall: rating, comment: comment.trim() },
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (response.status === 401) {
        window.location.assign(`/auth/login?role=customer&next=${encodeURIComponent(window.location.pathname)}`)
        return
      }
      if (!response.ok) {
        if (data.next_available_at) setNextAt(data.next_available_at as string)
        if (data.active) setCoupon(data.active as Coupon)
        throw new Error(data.error || 'Could not get your coupon. Try again.')
      }
      setCoupon(data as Coupon)
      setNextAt((data.next_available_at as string | null) ?? null)
      setOpenCard(null)
      setAnnouncement(data.message || 'Your coupon is ready.')
      if (data.review) onReviewAdded?.(data.review as NewReview)
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not get your coupon. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  async function copyCode() {
    if (!coupon?.voucher_code) return
    try {
      await navigator.clipboard.writeText(coupon.voucher_code)
      setCopied(true)
      setAnnouncement('Coupon code copied.')
    } catch {
      setError('Could not copy the code. Select it and copy it instead.')
    }
  }

  const cards = offers.length
    ? offers.map((offer) => ({
        id: offer.id,
        offerId: offer.id as string | null,
        eyebrow: `${offerPercent(offer)}% off`,
        title: offer.name,
        lines: [
          [offer.minimum_bill != null ? `Minimum bill ${pkr(offer.minimum_bill)}` : null, offer.maximum_saving != null ? `Maximum saving ${pkr(offer.maximum_saving)}` : null].filter(Boolean).join(' · '),
          `Valid ${readableDate(offer.valid_from)} to ${readableDate(offer.valid_till)}`,
          offer.description || '',
        ].filter(Boolean),
      }))
    : [{
        id: DEFAULT_CARD_ID,
        offerId: null,
        eyebrow: `${range} off · Every day`,
        title: DEFAULT_OFFER_NAME,
        lines: [
          `A surprise discount of ${range} off your total bill.`,
          `Write a quick review of the food you had to unlock it, then use the coupon within ${rules.coupon_minutes} minutes.`,
        ],
      }]

  return (
    <section className="space-y-5" aria-labelledby="restaurant-offers-title">
      <div>
        <p className="esr-eyebrow">A little extra value</p>
        <h2 id="restaurant-offers-title" className="esr-serif mt-2 text-3xl font-normal sm:text-4xl">Offers at this restaurant</h2>
      </div>

      {coupon?.voucher_code && (
        <div className="rounded-2xl border-2 border-dashed border-[var(--crimson)] bg-white p-5 sm:p-6" aria-labelledby="active-coupon-title">
          <h3 id="active-coupon-title" className="esr-serif text-xl">{couponExpired ? 'Your coupon has expired' : 'Your coupon'}</h3>
          <div className="mt-3 flex flex-wrap items-end gap-x-6 gap-y-2">
            <p className={`text-3xl font-bold tracking-wider ${couponExpired ? 'text-[var(--muted)] line-through' : 'text-[var(--plum)]'}`}>{coupon.voucher_code}</p>
            {coupon.discount_percent != null && <p className="text-lg font-semibold text-[var(--crimson)]">{Math.round(coupon.discount_percent)}% off {coupon.is_default ? 'your total bill' : ''}</p>}
          </div>
          {(coupon.minimum_bill != null || coupon.maximum_saving != null) && (
            <p className="mt-1 text-sm text-[var(--muted)]">
              {[coupon.minimum_bill != null ? `Minimum bill ${pkr(coupon.minimum_bill)}` : null, coupon.maximum_saving != null ? `Maximum saving ${pkr(coupon.maximum_saving)}` : null].filter(Boolean).join(' · ')}
            </p>
          )}
          {!couponExpired && coupon.expires_at && (
            <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-[var(--plum)]">
              <Clock3 aria-hidden="true" size={16} />
              {coupon.is_default || (couponLeft != null && couponLeft <= 24 * 60)
                ? `Valid until ${PK_TIME.format(new Date(coupon.expires_at))} (${couponLeft} min left)`
                : `Valid until ${PK_DATE_TIME.format(new Date(coupon.expires_at))}`}
            </p>
          )}
          {!couponExpired && (
            <>
              <p className="mt-2 text-sm text-[var(--muted)]">Show this code to the restaurant when you pay.</p>
              <button type="button" onClick={() => void copyCode()} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] bg-white px-3 text-sm font-semibold text-[var(--crimson)]">
                {copied ? <Check aria-hidden="true" size={16} /> : <Copy aria-hidden="true" size={16} />}{copied ? 'Copied' : 'Copy code'}
              </button>
            </>
          )}
        </div>
      )}

      {waiting && (
        <p role="status" className="rounded-xl bg-[var(--surface-muted)] px-4 py-3 text-sm font-semibold text-[var(--plum)]">
          You can get your next coupon at {restaurant.name} after {PK_DATE_TIME.format(new Date(waiting))}.
        </p>
      )}

      <div className="space-y-4">
        {cards.map((card) => {
          const isOpen = openCard === card.id
          const panelId = `avail-panel-${card.id}`
          return (
            <article key={card.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-5 sm:p-6">
              <div className="grid gap-5 lg:grid-cols-[1fr_auto] lg:items-center">
                <div className="space-y-2">
                  <p className="esr-eyebrow">{card.eyebrow}</p>
                  <h3 className="esr-serif text-2xl font-normal">{card.title}</h3>
                  {card.lines.map((line) => <p key={line} className="text-sm leading-6 text-[var(--muted)]">{line}</p>)}
                  <p className="text-sm leading-6 text-[var(--muted)]">One coupon per restaurant every {rules.cooldown_hours} hours.</p>
                </div>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  disabled={Boolean(waiting)}
                  onClick={() => startAvail(card.id)}
                  className="esr-primary-button inline-flex min-h-11 items-center justify-center rounded-xl px-5 py-3 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {waiting ? 'Coupon used today' : 'Avail discount →'}
                </button>
              </div>

              <div id={panelId} hidden={!isOpen} ref={isOpen ? panelRef : undefined} tabIndex={-1} className="mt-5 rounded-xl border border-[var(--border)] bg-white p-4 outline-none focus-visible:ring-2 focus-visible:ring-[var(--crimson)] sm:p-6">
                {isOpen && (
                  <form onSubmit={(event) => void submit(event, card.offerId)} className="space-y-4" noValidate>
                    <div>
                      <h4 className="esr-serif text-xl">How was the food?</h4>
                      <p className="mt-1 text-sm text-[var(--muted)]">Review what you ate at {restaurant.name} to unlock your coupon. Your review is shown on this page.</p>
                    </div>
                    <fieldset>
                      <legend className="mb-2 text-sm font-semibold text-[var(--plum)]">Your rating</legend>
                      <div className="flex flex-wrap gap-1">
                        {[1, 2, 3, 4, 5].map((value) => (
                          <button key={value} type="button" aria-label={`${value} ${value === 1 ? 'star' : 'stars'}`} aria-pressed={rating === value} onClick={() => setRating(value)} className="inline-flex h-11 w-11 items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--crimson)]">
                            <Star aria-hidden="true" className={value <= rating ? 'fill-[var(--crimson)] text-[var(--crimson)]' : 'text-[var(--muted)]'} size={22} />
                          </button>
                        ))}
                      </div>
                    </fieldset>
                    <div>
                      <label htmlFor={`avail-review-${card.id}`} className="block text-sm font-semibold text-[var(--plum)]">Your review</label>
                      <textarea id={`avail-review-${card.id}`} value={comment} onChange={(event) => setComment(event.target.value)} rows={3} maxLength={2000} placeholder="What did you order, and how was it?" className="mt-2 w-full rounded-xl border border-[var(--border)] bg-white p-3 text-base text-[var(--foreground)] placeholder:text-[var(--muted)] focus-visible:ring-2 focus-visible:ring-[var(--crimson)]" />
                    </div>
                    {error && <p role="alert" className="text-sm font-semibold text-[var(--crimson)]">{error}</p>}
                    <button type="submit" disabled={submitting} className="esr-primary-button min-h-11 rounded-xl px-5 py-3 text-sm disabled:opacity-60">
                      {submitting ? 'Getting your coupon…' : 'Submit review & get coupon'}
                    </button>
                  </form>
                )}
              </div>
            </article>
          )
        })}
      </div>
      {error && !openCard && <p role="alert" className="text-sm font-semibold text-[var(--crimson)]">{error}</p>}
      <p className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</p>
    </section>
  )
}
