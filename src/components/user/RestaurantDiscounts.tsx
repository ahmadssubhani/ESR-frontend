'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { useEffect, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, X } from 'lucide-react'
import { FALLBACK_RULES, DEFAULT_OFFER_NAME, RATING_OPTIONS, percentRangeLabel, type DiscountRules } from '@/lib/discounts'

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

export type NewReview = { id: string; rating_overall: number | null; comment: string | null; created_at: string }

type Props = {
  restaurant: DiscountPlace
  offers: DiscountOffer[]
  userId: string | null
  /** Called with the review that unlocked a coupon, so the page can list it. */
  onReviewAdded?: (review: NewReview) => void
}

type Card = {
  id: string
  offerId: string | null
  percentLabel: string
  eyebrow: string
  title: string
  lines: string[]
}

const DEFAULT_CARD_ID = 'esr-default'
const MIN_REVIEW_LENGTH = 10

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

/**
 * Offers at a restaurant and "Avail discount": a dialog asks for an overall rating and a written
 * review, then the coupon is issued and the diner is taken to My discounts & vouchers, where the
 * code waits for the restaurant team to verify it. Restaurants without their own approved offer get
 * the ESR default discount (a random percentage off the total bill).
 */
export default function RestaurantDiscounts({ restaurant, offers, userId, onReviewAdded }: Props) {
  const router = useRouter()
  const [rules, setRules] = useState<DiscountRules>(FALLBACK_RULES)
  const [activeCard, setActiveCard] = useState<Card | null>(null)
  const [rating, setRating] = useState('')
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    fetch('/api/coupons/claim')
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled && data?.rules) setRules(data.rules as DiscountRules)
      })
      .catch((loadError) => console.error('Could not load discount rules:', loadError))
    return () => {
      cancelled = true
    }
  }, [])

  const range = percentRangeLabel(rules)

  const cards: Card[] = offers.length
    ? offers.map((offer) => ({
        id: offer.id,
        offerId: offer.id,
        percentLabel: `${offerPercent(offer)}%`,
        eyebrow: `${offerPercent(offer)}% off`,
        title: offer.name,
        lines: [
          [offer.minimum_bill ? `Minimum bill ${pkr(offer.minimum_bill)}` : null, offer.maximum_saving != null ? `Maximum saving ${pkr(offer.maximum_saving)}` : null].filter(Boolean).join(' · '),
          `Valid ${readableDate(offer.valid_from)} to ${readableDate(offer.valid_till)}`,
          offer.description || '',
        ].filter(Boolean),
      }))
    : [{
        id: DEFAULT_CARD_ID,
        offerId: null,
        percentLabel: range,
        eyebrow: `${range} off · Every day`,
        title: DEFAULT_OFFER_NAME,
        lines: [
          `A surprise discount of ${range} off your total bill.`,
          'Review your meal to unlock it, then show the code to the restaurant team when you pay.',
        ],
      }]

  function startAvail(card: Card) {
    if (!userId) {
      window.location.assign(`/auth/login?role=customer&next=${encodeURIComponent(window.location.pathname)}`)
      return
    }
    setError('')
    setRating('')
    setComment('')
    setActiveCard(card)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!activeCard) return
    if (!rating) {
      setError('Choose an overall rating.')
      return
    }
    if (comment.trim().length < MIN_REVIEW_LENGTH) {
      setError('Write at least a sentence about your meal.')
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
          offer_id: activeCard.offerId,
          place: { name: restaurant.name, address: restaurant.address, city: restaurant.city, area: restaurant.area, lat: restaurant.lat, lng: restaurant.lng, category: restaurant.category },
          review: { rating_overall: Number(rating), comment: comment.trim() },
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (response.status === 401) {
        window.location.assign(`/auth/login?role=customer&next=${encodeURIComponent(window.location.pathname)}`)
        return
      }
      if (!response.ok) throw new Error(data.error || 'Could not get your code. Try again.')
      if (data.review) onReviewAdded?.(data.review as NewReview)
      router.push(`/user/vouchers?new=${encodeURIComponent(String(data.id || ''))}`)
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not get your code. Try again.')
      setSubmitting(false)
    }
  }

  return (
    <section className="space-y-5" aria-labelledby="restaurant-offers-title">
      <div>
        <p className="esr-eyebrow">A little extra value</p>
        <h2 id="restaurant-offers-title" className="esr-serif mt-2 text-3xl font-normal sm:text-4xl">Offers at this restaurant</h2>
      </div>

      <div className="space-y-4">
        {cards.map((card) => (
          <article key={card.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-5 sm:p-6">
            <div className="grid gap-5 lg:grid-cols-[1fr_auto] lg:items-center">
              <div className="space-y-2">
                <p className="esr-eyebrow">{card.eyebrow}</p>
                <h3 className="esr-serif text-2xl font-normal">{card.title}</h3>
                {card.lines.map((line) => <p key={line} className="text-sm leading-6 text-[var(--muted)]">{line}</p>)}
              </div>
              <button
                type="button"
                onClick={() => startAvail(card)}
                className="esr-primary-button inline-flex min-h-11 items-center justify-center rounded-xl px-5 py-3 text-sm transition-colors"
              >
                Avail discount →
              </button>
            </div>
          </article>
        ))}
      </div>

      <Dialog.Root open={Boolean(activeCard)} onOpenChange={(open) => { if (!open && !submitting) setActiveCard(null) }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--plum)]/55 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] border border-[var(--border)] bg-white p-5 shadow-2xl sm:p-9">
            {activeCard && (
              <>
                <div className="flex items-start justify-between gap-4">
                  <p className="pt-2 text-xs font-bold uppercase tracking-[0.18em] text-[var(--crimson)]">
                    {restaurant.name} · {activeCard.percentLabel} off
                  </p>
                  <Dialog.Close asChild>
                    <button type="button" aria-label="Close" disabled={submitting} className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#FBE9E5] text-[var(--plum)] hover:bg-[var(--surface-muted)] disabled:opacity-60">
                      <X aria-hidden="true" size={20} />
                    </button>
                  </Dialog.Close>
                </div>

                <ol className="mt-4 grid grid-cols-2 gap-2.5 text-sm" aria-label="Steps">
                  <li aria-current="step" className="rounded-lg bg-[var(--crimson)] px-3.5 py-3 font-semibold text-white">1. Review your meal</li>
                  <li className="rounded-lg bg-[#FBE9E5] px-3.5 py-3 text-[var(--plum)]">2. Get your code</li>
                </ol>

                <Dialog.Title className="esr-serif mt-8 text-3xl font-bold text-[var(--plum)] sm:text-4xl">How was your meal?</Dialog.Title>
                <Dialog.Description className="mt-4 text-base leading-7 text-[var(--muted)] sm:text-lg">
                  Share your honest experience, then show your code to the restaurant team.
                </Dialog.Description>

                <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-5" noValidate>
                  <label className="grid gap-2 text-sm text-[var(--muted)] sm:max-w-[18rem]">
                    Overall rating
                    <span className="relative">
                      <select
                        required
                        value={rating}
                        onChange={(event) => setRating(event.target.value)}
                        className="h-14 w-full appearance-none rounded-xl border border-[var(--input-border)] bg-white px-4 pr-10 text-base text-[var(--plum)]"
                      >
                        <option value="">Select rating</option>
                        {RATING_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>{option.value} · {option.label}</option>
                        ))}
                      </select>
                      <ChevronDown aria-hidden="true" size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--plum)]" />
                    </span>
                  </label>

                  <label className="grid gap-2 text-sm text-[var(--muted)]">
                    Your review
                    <textarea
                      required
                      rows={4}
                      minLength={MIN_REVIEW_LENGTH}
                      maxLength={2000}
                      value={comment}
                      onChange={(event) => setComment(event.target.value)}
                      placeholder="What did you order, and how was it?"
                      className="rounded-xl border border-[var(--input-border)] bg-white p-4 text-base text-[var(--foreground)] placeholder:text-[var(--muted)]"
                    />
                  </label>
                  <p className="text-sm text-[var(--muted)]">Your review is shown on this restaurant&apos;s page and helps other diners find good offers.</p>

                  {error && <p role="alert" className="rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--crimson)]">{error}</p>}

                  <button type="submit" disabled={submitting} className="min-h-14 rounded-xl bg-[var(--crimson)] px-7 text-lg font-bold text-white disabled:opacity-60">
                    {submitting ? 'Getting your code…' : 'Submit review & get code →'}
                  </button>
                </form>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  )
}
