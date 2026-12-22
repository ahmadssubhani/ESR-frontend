/**
 * A claimed voucher keeps the terms it was claimed under. These are saved on the claim
 * (user_coupons) when it is created, and verify-code uses them even if the offer is later
 * edited, paused or waiting for re-approval. Only an ESR rejection blocks a claimed voucher.
 */
export type ClaimTerms = {
  discount_percent: number | null
  minimum_bill: number | null
  maximum_saving: number | null
  expires_at: string | null
}

type OfferTermsSource = {
  discount_percent: number | null
  minimum_bill: number | null
  maximum_saving: number | null
  original_price: number | null
  discounted_price: number | null
  valid_till: string | null
}

/** Same formula as public.esr_offer_discount_percent in portal hardening part 1. */
export function offerDiscountPercent(offer: Pick<OfferTermsSource, 'discount_percent' | 'original_price' | 'discounted_price'>): number | null {
  if (offer.discount_percent != null) return Number(offer.discount_percent)
  const original = Number(offer.original_price)
  if (original > 0) return Math.round((1 - Number(offer.discounted_price) / original) * 10000) / 100
  return null
}

/** The terms to save on a new claim. */
export function termsFromOffer(offer: OfferTermsSource): ClaimTerms {
  return {
    discount_percent: offerDiscountPercent(offer),
    minimum_bill: offer.minimum_bill ?? 0,
    maximum_saving: offer.maximum_saving,
    expires_at: offer.valid_till,
  }
}

type VoucherCheck = { ok: true; saving: number } | { ok: false; status: number; error: string }

/**
 * Decides whether a claimed voucher can be used for this bill. Claims made before the terms were
 * saved (null fields) fall back to the offer's current terms.
 */
export function checkVoucher(
  claim: ClaimTerms & { status: string },
  offer: OfferTermsSource & { approval_state?: string | null },
  bill: number,
  now: number
): VoucherCheck {
  if (claim.status === 'verified') return { ok: false, status: 409, error: 'This voucher code has already been used.' }
  if (claim.status === 'expired') return { ok: false, status: 410, error: 'This voucher code has expired.' }
  if (offer.approval_state === 'rejected') {
    return { ok: false, status: 409, error: 'ESR has rejected this offer, so its vouchers cannot be used.' }
  }

  const fallback = termsFromOffer(offer)
  const percent = claim.discount_percent ?? fallback.discount_percent
  const minimum = Number(claim.minimum_bill ?? fallback.minimum_bill ?? 0)
  const maximum = claim.maximum_saving ?? fallback.maximum_saving
  const expiresAt = claim.expires_at ?? fallback.expires_at

  if (expiresAt && now > new Date(expiresAt).getTime()) return { ok: false, status: 410, error: 'This voucher code has expired.' }
  if (percent == null || !Number.isFinite(Number(percent)) || percent <= 0 || percent > 100) {
    return { ok: false, status: 422, error: 'This voucher has invalid discount terms.' }
  }
  if (!Number.isFinite(bill) || bill < 0) return { ok: false, status: 400, error: 'Enter a valid bill amount.' }
  if (bill < minimum) return { ok: false, status: 400, error: `The minimum bill is PKR ${minimum.toLocaleString('en-PK')}.` }

  let saving = (bill * Number(percent)) / 100
  if (maximum != null) saving = Math.min(saving, Number(maximum))
  return { ok: true, saving: Math.round(saving * 100) / 100 }
}
