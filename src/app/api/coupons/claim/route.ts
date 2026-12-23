import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient, getApiUser } from '@/lib/supabase/server'
import { isPubliclyVisible } from '@/lib/restaurant-visibility'
import { termsFromOffer } from '@/lib/voucher-terms'
import { cooldownFromError, parseDiscountReview, randomDiscountPercent, type DiscountRules } from '@/lib/discounts'
import {
  ensureDefaultOffer,
  freshVoucherCode,
  importExternalRestaurant,
  loadDiscountRules,
  secureRandom,
  UUID_PATTERN,
  type ExternalPlace,
} from '@/lib/discounts-server'

/**
 * Avail discount.
 *
 * GET  The discount rules (range of the ESR default discount) and whether the caller is signed in.
 * POST { restaurant_id, offer_id?, place?, review: { rating_overall, comment } }
 *      Saves the review, then issues a coupon: for the restaurant's own approved offer (offer_id), or
 *      the ESR default offer (random % off the total bill) when it has none. No limit on how many
 *      coupons a diner gets; each one needs its own review. An unused coupon stays valid until its
 *      offer ends (the ESR default offer does not end). The restaurant verifies it at the till.
 */


const CLAIM_FIELDS = 'id, voucher_code, used_at, expires_at, discount_percent, minimum_bill, maximum_saving, status, offer_id, offers(name, is_esr_default)'

type ClaimRow = {
  id: string
  voucher_code: string | null
  used_at: string
  expires_at: string | null
  discount_percent: number | null
  minimum_bill: number | null
  maximum_saving: number | null
  status: string
  offer_id: string
  offers: { name: string; is_esr_default: boolean } | { name: string; is_esr_default: boolean }[] | null
}

function couponView(claim: ClaimRow) {
  const offer = Array.isArray(claim.offers) ? claim.offers[0] : claim.offers
  return {
    voucher_code: claim.voucher_code,
    discount_percent: claim.discount_percent,
    minimum_bill: claim.minimum_bill,
    maximum_saving: claim.maximum_saving,
    expires_at: claim.expires_at,
    claimed_at: claim.used_at,
    offer_id: claim.offer_id,
    offer_name: offer?.name ?? null,
    is_default: offer?.is_esr_default ?? false,
  }
}

function publicRules(rules: DiscountRules) {
  return {
    min_percent: rules.min_percent,
    max_percent: rules.max_percent,
  }
}

function couponWithId(claim: ClaimRow) {
  return { id: claim.id, ...couponView(claim) }
}

export async function GET() {
  const db = createServiceClient()
  const rules = await loadDiscountRules(db)
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  return NextResponse.json({ rules: publicRules(rules), signed_in: Boolean(user) })
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Please sign in to avail this discount.' }, { status: 401 })

  const { data: isCustomer, error: membershipError } = await supabase.rpc('is_customer_account')
  if (membershipError) {
    console.error('Could not verify customer membership before a claim:', membershipError.message)
    return NextResponse.json({ error: 'Could not verify your customer account.' }, { status: 500 })
  }
  if (!isCustomer) return NextResponse.json({ error: 'Register as a customer to avail discounts.' }, { status: 403 })

  const body = (await request.json().catch(() => null)) as {
    restaurant_id?: unknown
    offer_id?: unknown
    place?: ExternalPlace
    review?: unknown
  } | null
  const requested = typeof body?.restaurant_id === 'string' ? body.restaurant_id.trim() : ''
  if (!requested) return NextResponse.json({ error: 'restaurant_id is required.' }, { status: 400 })
  const offerId = typeof body?.offer_id === 'string' && body.offer_id ? body.offer_id : null
  const review = parseDiscountReview(body?.review)
  if ('error' in review) return NextResponse.json({ error: review.error }, { status: 400 })

  const db = createServiceClient()
  const rules = await loadDiscountRules(db)

  // 1. The restaurant: saved already, or a Discover place saved now.
  let restaurantId = requested
  if (!UUID_PATTERN.test(requested)) {
    const imported = await importExternalRestaurant(db, requested, body?.place ?? null)
    if ('error' in imported) return NextResponse.json({ error: imported.error }, { status: imported.status })
    restaurantId = imported.id
  }
  const { data: restaurant, error: restaurantError } = await db
    .from('restaurants')
    .select('id, name, is_active, needs_review')
    .eq('id', restaurantId)
    .maybeSingle()
  if (restaurantError) return NextResponse.json({ error: 'Could not load this restaurant.' }, { status: 500 })
  if (!restaurant || !isPubliclyVisible(restaurant)) return NextResponse.json({ error: 'Discounts are not available at this restaurant.' }, { status: 404 })

  const now = Date.now()

  // 2. The offer: the restaurant's own approved offer, or the ESR default one when it has none.
  const nowIso = new Date(now).toISOString()
  const { data: ownOffers, error: ownError } = await db
    .from('offers')
    .select('id, name, approval_status, status, is_redeemable, is_bumper, valid_from, valid_till, restaurant_id, discount_percent, minimum_bill, maximum_saving, original_price, discounted_price')
    .eq('restaurant_id', restaurantId)
    .eq('is_esr_default', false)
    .eq('approval_state', 'approved')
    .eq('status', 'active')
    .eq('is_redeemable', true)
    .eq('is_bumper', false)
    .lte('valid_from', nowIso)
    .gte('valid_till', nowIso)
  if (ownError) return NextResponse.json({ error: 'Could not load this restaurant\'s offers.' }, { status: 500 })

  let offer: { id: string; name: string; valid_till?: string | null }
  let terms: { discount_percent: number | null; minimum_bill: number | null; maximum_saving: number | null; expires_at: string | null }
  let isDefault = false
  if (ownOffers?.length) {
    const chosen = offerId ? ownOffers.find((item) => item.id === offerId) : ownOffers.length === 1 ? ownOffers[0] : null
    if (!chosen) return NextResponse.json({ error: 'Choose one of this restaurant\'s current offers.' }, { status: 409 })
    offer = chosen
    terms = termsFromOffer(chosen)
  } else {
    try {
      offer = await ensureDefaultOffer(db, restaurantId)
    } catch (error) {
      console.error('Could not prepare the ESR default offer:', error)
      return NextResponse.json({ error: 'Could not prepare a discount at this restaurant.' }, { status: 500 })
    }
    isDefault = true
    terms = {
      discount_percent: randomDiscountPercent(rules, secureRandom),
      minimum_bill: null,
      maximum_saving: null,
      // The default offer does not end, so neither does the coupon until it is used.
      expires_at: offer.valid_till ?? null,
    }
  }

  // 3. The coupon record the claim belongs to (one per offer).
  let couponId: string
  {
    const { data: active, error } = await db.from('coupons').select('id').eq('offer_id', offer.id).eq('active', true).limit(1)
    if (error) return NextResponse.json({ error: 'Could not prepare this coupon.' }, { status: 500 })
    if (active?.length) couponId = active[0].id
    else {
      const { data: created, error: createError } = await db
        .from('coupons')
        .insert({ offer_id: offer.id, code: '', active: true, valid_from: nowIso, valid_till: null })
        .select('id')
        .single()
      if (createError || !created) return NextResponse.json({ error: 'Could not prepare this coupon.' }, { status: 500 })
      couponId = created.id
    }
  }

  // 4. The review (each coupon needs a fresh one).
  const { data: savedReview, error: reviewError } = await db
    .from('reviews')
    .insert({
      restaurant_id: restaurantId,
      offer_id: isDefault ? null : offer.id,
      user_id: user.id,
      comment: review.comment,
      rating_overall: review.rating,
      rating_taste: review.rating,
      rating_ambiance: review.rating,
      rating_quality: review.rating,
      rating_money_value: review.rating,
      tags: [],
      is_active: true,
    })
    .select('id, rating_overall, comment, created_at')
    .single()
  if (reviewError || !savedReview) {
    const cooldown = cooldownFromError(reviewError)
    if (cooldown) {
      return NextResponse.json({ error: 'The database still has the old once-a-day limit. Run discounts part 5 to remove it.' }, { status: 429 })
    }
    console.error('Review for a discount failed:', reviewError?.message)
    return NextResponse.json({ error: 'Could not save your review. Try again.' }, { status: 500 })
  }

  // 5. The coupon. If it cannot be issued, the review is removed again so the diner can retry.
  let claim: ClaimRow | null = null
  let claimError: { message?: string; details?: string; code?: string } | null = null
  try {
    const code = await freshVoucherCode(db, restaurantId)
    const result = await db
      .from('user_coupons')
      .insert({
        user_id: user.id,
        coupon_id: couponId,
        offer_id: offer.id,
        restaurant_id: restaurantId,
        review_id: savedReview.id,
        voucher_code: code,
        ...terms,
      })
      .select(CLAIM_FIELDS)
      .single()
    claim = result.data as unknown as ClaimRow | null
    claimError = result.error
  } catch (error) {
    claimError = { message: error instanceof Error ? error.message : 'Could not create a voucher code.' }
  }
  if (claimError || !claim) {
    const { error: cleanupError } = await db.from('reviews').delete().eq('id', savedReview.id)
    if (cleanupError) console.error('Could not remove the review of a failed claim:', cleanupError.message)
    const cooldown = cooldownFromError(claimError)
    if (cooldown) {
      return NextResponse.json({ error: 'The database still has the old once-a-day limit. Run discounts part 5 to remove it.' }, { status: 429 })
    }
    console.error('Claim insert failed:', claimError?.message)
    return NextResponse.json({ error: 'Could not create your coupon. Try again.' }, { status: 500 })
  }

  return NextResponse.json({
    claimed: true,
    ...couponWithId(claim),
    restaurant_id: restaurantId,
    review: savedReview,
    message: isDefault
      ? `You got ${claim.discount_percent}% off your total bill. Show this code to the restaurant team when you pay.`
      : 'Coupon ready. Show this code to the restaurant team when you pay.',
  }, { status: 201 })
}
