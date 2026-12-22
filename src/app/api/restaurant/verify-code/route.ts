import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceApi } from '@/lib/api/workspace-api-auth'

type OfferData = {
  restaurant_id: string
  status: string
  approval_status: boolean
  approval_state?: string | null
  is_redeemable: boolean
  valid_from: string
  valid_till: string
  discount_percent: number | null
  minimum_bill: number | null
  maximum_saving: number | null
  original_price: number
  discounted_price: number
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
  if (!/^ESR-\d{5,8}$/.test(normalizedCode) || !Number.isFinite(bill) || bill < 0) {
    return NextResponse.json({ error: 'Enter a valid ESR voucher code and bill amount.' }, { status: 400 })
  }

  const admin = auth.db
  const { data: claimData, error: claimError } = await admin
    .from('user_coupons')
    .select('id, status, voucher_code, used_at, offers!inner(restaurant_id, status, approval_status, approval_state, is_redeemable, valid_from, valid_till, discount_percent, minimum_bill, maximum_saving, original_price, discounted_price)')
    .eq('voucher_code', normalizedCode)
    .maybeSingle()
  if (claimError) {
    console.error('Voucher lookup failed:', claimError.message)
    return NextResponse.json({ error: 'Could not check the voucher right now.' }, { status: 500 })
  }
  const claim = claimData as unknown as {
    id: string
    status: string
    voucher_code: string
    used_at: string
    offers: OfferData | OfferData[]
  } | null

  if (!claim) return NextResponse.json({ error: 'Unknown voucher code.' }, { status: 404 })
  const offer = Array.isArray(claim.offers) ? claim.offers[0] : claim.offers
  if (!offer || offer.restaurant_id !== restaurantId) {
    return NextResponse.json({ error: 'This voucher is not for your restaurant.' }, { status: 404 })
  }
  if (claim.status === 'verified') return NextResponse.json({ error: 'This voucher code has already been used.' }, { status: 409 })

  const now = Date.now()
  if (offer.approval_state === 'pending' || offer.approval_state === 'rejected') {
    return NextResponse.json({
      error: offer.approval_state === 'pending'
        ? 'This offer is waiting for ESR approval, so its vouchers cannot be used until it is approved.'
        : 'ESR has not approved this offer, so its vouchers cannot be used.',
    }, { status: 409 })
  }
  if (offer.status === 'paused') return NextResponse.json({ error: 'This offer is paused. Resume it to accept its vouchers.' }, { status: 409 })
  if (offer.status !== 'active' || !offer.approval_status || !offer.is_redeemable || now < new Date(offer.valid_from).getTime() || now > new Date(offer.valid_till).getTime()) {
    return NextResponse.json({ error: 'This voucher code has expired.' }, { status: 410 })
  }
  const minimumBill = Number(offer.minimum_bill || 0)
  if (bill < minimumBill) return NextResponse.json({ error: `The minimum bill is PKR ${minimumBill.toLocaleString('en-PK')}.` }, { status: 400 })

  const percent = Number(offer.discount_percent || (offer.original_price ? (1 - offer.discounted_price / offer.original_price) * 100 : 0))
  let saving = bill * percent / 100
  if (offer.maximum_saving != null) saving = Math.min(saving, Number(offer.maximum_saving))
  if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
    return NextResponse.json({ error: 'This offer has invalid discount terms.' }, { status: 422 })
  }
  const { data: verified, error } = await admin
    .from('user_coupons')
    .update({
      status: 'verified',
      bill_amount: bill,
      saving_amount: saving,
      verified_at: new Date().toISOString(),
      verified_by: user.id,
    })
    .eq('id', claim.id)
    .eq('status', 'issued')
    .select('id')
    .maybeSingle()
  if (error) return NextResponse.json({ error: 'Could not verify the voucher.' }, { status: 500 })
  if (!verified) return NextResponse.json({ error: 'This voucher code has already been used.' }, { status: 409 })
  return NextResponse.json({ saving_amount: saving })
}
