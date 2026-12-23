import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceApi } from '@/lib/api/workspace-api-auth'
import { checkVoucher, type ClaimTerms } from '@/lib/voucher-terms'

type OfferData = {
  restaurant_id: string
  approval_state: string | null
  valid_till: string | null
  discount_percent: number | null
  minimum_bill: number | null
  maximum_saving: number | null
  original_price: number | null
  discounted_price: number | null
}

function currentTimestamp() {
  return Date.now()
}

export async function POST(request: NextRequest) {
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const { user, restaurantId } = auth

  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Enter a voucher code and bill amount.' }, { status: 400 })
  const { code, bill_amount } = body as { code?: unknown; bill_amount?: unknown }
  const normalizedCode = typeof code === 'string' ? code.trim().toUpperCase() : ''
  const bill = Number(bill_amount)
  // New codes are ESR-12345; codes from before part 4 are ESR- plus 8 letters or digits.
  if (!/^ESR-[A-Z0-9]{5,12}$/.test(normalizedCode) || !Number.isFinite(bill) || bill < 0) {
    return NextResponse.json({ error: 'Enter a valid ESR voucher code and bill amount.' }, { status: 400 })
  }

  const admin = auth.db
  const { data: claimData, error: claimError } = await admin
    .from('user_coupons')
    .select('id, status, voucher_code, used_at, discount_percent, minimum_bill, maximum_saving, expires_at, offers!inner(restaurant_id, approval_state, valid_till, discount_percent, minimum_bill, maximum_saving, original_price, discounted_price)')
    .eq('voucher_code', normalizedCode)
    // Short codes (ESR-12345) can repeat over the months, so only this restaurant's newest claim counts.
    .eq('restaurant_id', restaurantId)
    .order('used_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (claimError) {
    console.error('Voucher lookup failed:', claimError.message)
    return NextResponse.json({ error: 'Could not check the voucher right now.' }, { status: 500 })
  }
  const claim = claimData as unknown as (ClaimTerms & { id: string; status: string; offers: OfferData | OfferData[] }) | null
  if (!claim) return NextResponse.json({ error: 'Unknown voucher code.' }, { status: 404 })
  const offer = Array.isArray(claim.offers) ? claim.offers[0] : claim.offers
  if (!offer || offer.restaurant_id !== restaurantId) {
    return NextResponse.json({ error: 'This voucher is not for your restaurant.' }, { status: 404 })
  }

  // The voucher's saved terms apply, even if the offer was edited, paused or is awaiting
  // re-approval since it was claimed. Only an ESR rejection blocks it.
  const check = checkVoucher(claim, offer, bill, currentTimestamp())
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status })

  const { data: verified, error } = await admin
    .from('user_coupons')
    .update({
      status: 'verified',
      bill_amount: bill,
      saving_amount: check.saving,
      verified_at: new Date().toISOString(),
      verified_by: user.id,
    })
    .eq('id', claim.id)
    .eq('status', 'issued')
    .select('id')
    .maybeSingle()
  if (error) return NextResponse.json({ error: 'Could not verify the voucher.' }, { status: 500 })
  if (!verified) return NextResponse.json({ error: 'This voucher code has already been used.' }, { status: 409 })
  return NextResponse.json({ saving_amount: check.saving })
}
