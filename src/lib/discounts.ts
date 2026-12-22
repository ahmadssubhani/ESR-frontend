/**
 * ESR discount rules shared by the diner site, the restaurant portal and the API.
 * Every restaurant has a discount: its own approved offer, or else the ESR default offer
 * (a random percentage off the total bill, within the range the ESR admin sets).
 * Each coupon needs a fresh review, and a diner gets at most one coupon per restaurant
 * within the waiting time (default 24 hours, counted from when the coupon is issued).
 */

export type DiscountRules = {
  min_percent: number
  max_percent: number
  coupon_minutes: number
  cooldown_hours: number
}

export const FALLBACK_RULES: DiscountRules = { min_percent: 5, max_percent: 25, coupon_minutes: 60, cooldown_hours: 24 }

export const DEFAULT_OFFER_NAME = 'ESR diner discount'

type SettingsRow = {
  default_min_percent?: number | string | null
  default_max_percent?: number | string | null
  default_coupon_minutes?: number | string | null
  claim_cooldown_hours?: number | string | null
} | null | undefined

function positive(value: unknown, fallback: number) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : fallback
}

/** Settings row from esr_settings → rules; missing or broken values fall back to the defaults. */
export function rulesFromSettings(row: SettingsRow): DiscountRules {
  const min = positive(row?.default_min_percent, FALLBACK_RULES.min_percent)
  const max = positive(row?.default_max_percent, FALLBACK_RULES.max_percent)
  return {
    min_percent: Math.min(min, max),
    max_percent: Math.max(min, max),
    coupon_minutes: Math.round(positive(row?.default_coupon_minutes, FALLBACK_RULES.coupon_minutes)),
    cooldown_hours: Math.round(positive(row?.claim_cooldown_hours, FALLBACK_RULES.cooldown_hours)),
  }
}

/** A whole percentage between min and max (inclusive). `random` returns [0, 1). */
export function randomDiscountPercent(rules: Pick<DiscountRules, 'min_percent' | 'max_percent'>, random: () => number) {
  const low = Math.ceil(rules.min_percent)
  const high = Math.max(low, Math.floor(rules.max_percent))
  return low + Math.floor(random() * (high - low + 1))
}

/** Short voucher code, e.g. ESR-14430. `random` returns [0, 1). */
export function mintShortCode(random: () => number) {
  return `ESR-${10000 + Math.floor(random() * 90000)}`
}

export function percentRangeLabel(rules: Pick<DiscountRules, 'min_percent' | 'max_percent'>) {
  const low = Math.ceil(rules.min_percent)
  const high = Math.floor(rules.max_percent)
  return low === high ? `${low}%` : `${low}–${high}%`
}

/** When the diner can get the next coupon at this restaurant, or null if they can now. */
export function nextAvailableAt(lastClaimAt: string | null | undefined, cooldownHours: number, now: number): string | null {
  if (!lastClaimAt) return null
  const at = new Date(lastClaimAt).getTime() + cooldownHours * 3_600_000
  return Number.isFinite(at) && at > now ? new Date(at).toISOString() : null
}

/** Recognises the database's waiting-time refusals (part 4 triggers). */
export function cooldownFromError(error: { message?: string | null; details?: string | null } | null | undefined) {
  const message = error?.message || ''
  const kind = message.includes('ESR_CLAIM_COOLDOWN') ? 'claim' : message.includes('ESR_REVIEW_COOLDOWN') ? 'review' : null
  if (!kind) return null
  const until = error?.details && !Number.isNaN(new Date(error.details).getTime()) ? new Date(error.details).toISOString() : null
  return { kind, until } as const
}

/** Review sent with Avail discount: a star rating and a written review are both required. */
export function parseDiscountReview(value: unknown): { error: string } | { rating: number; comment: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'Write a short review of your visit first.' }
  const { rating_overall, comment } = value as { rating_overall?: unknown; comment?: unknown }
  const rating = Number(rating_overall)
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: 'Choose a rating from 1 to 5 stars.' }
  const text = typeof comment === 'string' ? comment.trim() : ''
  if (text.length < 10) return { error: 'Write at least a sentence (10 characters) about the food you had.' }
  if (text.length > 2000) return { error: 'Reviews can be up to 2,000 characters.' }
  return { rating, comment: text }
}
