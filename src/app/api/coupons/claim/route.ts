import { NextRequest, NextResponse } from 'next/server'
import { randomInt } from 'node:crypto'
import { createClient, createAdminClient, getApiUser } from '@/lib/supabase/server'
import { isPubliclyVisible } from '@/lib/restaurant-visibility'
import { termsFromOffer } from '@/lib/voucher-terms'

function mintVoucherCode() {
  return `ESR-${randomInt(10_000_000, 100_000_000)}`
}

async function assignVoucherCode(admin: Awaited<ReturnType<typeof createAdminClient>>, claimId: string) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = mintVoucherCode()
    const { data, error } = await admin.from('user_coupons')
      .update({ voucher_code: code })
      .eq('id', claimId)
      .is('voucher_code', null)
      .select('voucher_code')
      .maybeSingle()
    if (!error && data?.voucher_code) return data.voucher_code
    if (!error) {
      const { data: existing, error: lookupError } = await admin
        .from('user_coupons')
        .select('voucher_code')
        .eq('id', claimId)
        .single()
      if (lookupError || !existing?.voucher_code) throw lookupError || new Error('Voucher code was not stored.')
      return existing.voucher_code
    }
    if (error.code !== '23505') throw error
  }
  throw new Error('Could not generate a unique voucher code.')
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await getApiUser(supabase)
  if (!user) {
    return NextResponse.json({ error: 'Please sign in to claim this voucher.' }, { status: 401 })
  }

  const { data: isCustomer, error: membershipError } = await supabase.rpc('is_customer_account')
  if (membershipError) {
    console.error('Could not verify customer membership before claiming a voucher:', membershipError.message)
    return NextResponse.json({ error: 'Could not verify your customer account.' }, { status: 500 })
  }
  if (!isCustomer) {
    return NextResponse.json({ error: 'Register as a customer before claiming vouchers.' }, { status: 403 })
  }

  const body: unknown = await request.json().catch(() => null)
  const offerId = body && typeof body === 'object' && !Array.isArray(body) && 'offer_id' in body && typeof body.offer_id === 'string'
    ? body.offer_id
    : ''
  if (!offerId) {
    return NextResponse.json({ error: 'offer_id is required' }, { status: 400 })
  }

  const admin = await createAdminClient()
  const { data: offer, error: offerError } = await admin
    .from('offers')
    .select('id, name, approval_status, status, is_redeemable, is_bumper, valid_from, valid_till, restaurant_id, discount_percent, minimum_bill, maximum_saving, original_price, discounted_price, restaurants!inner(is_active, needs_review)')
    .eq('id', offerId)
    .maybeSingle()

  if (offerError) {
    console.error('Claim offer lookup failed:', offerError.message)
    return NextResponse.json({ error: 'Could not load this offer right now.' }, { status: 500 })
  }
  if (!offer) {
    return NextResponse.json({ error: 'Offer not found' }, { status: 404 })
  }
  const restaurant = Array.isArray(offer.restaurants) ? offer.restaurants[0] : offer.restaurants
  if (!offer.approval_status || offer.status !== 'active' || !offer.is_redeemable || offer.is_bumper || !isPubliclyVisible(restaurant)) {
    return NextResponse.json({ error: 'This offer cannot be claimed.' }, { status: 422 })
  }

  const now = Date.now()
  if (offer.valid_from && new Date(offer.valid_from).getTime() > now) {
    return NextResponse.json({ error: 'This offer is not active yet.' }, { status: 422 })
  }
  if (offer.valid_till && new Date(offer.valid_till).getTime() < now) {
    return NextResponse.json({ error: 'This offer has expired.' }, { status: 422 })
  }

  const { data: activeCoupons, error: couponLookupError } = await admin
    .from('coupons')
    .select('id, code, active')
    .eq('offer_id', offerId)
    .eq('active', true)
    .limit(1)
  if (couponLookupError) {
    console.error('Claim coupon lookup failed:', couponLookupError.message)
    return NextResponse.json({ error: 'Could not prepare this voucher right now.' }, { status: 500 })
  }
  let coupons = activeCoupons

  if (!coupons?.length) {
    const { data: created, error: couponError } = await admin
      .from('coupons')
      .insert({
        offer_id: offerId,
        code: '',
        active: true,
        valid_from: offer.valid_from,
        valid_till: offer.valid_till,
      })
      .select('id, code, active')
      .single()
    if (couponError || !created) {
      return NextResponse.json({ error: couponError?.message || 'Could not create a voucher code.' }, { status: 400 })
    }
    coupons = [created]
  }

  const coupon = coupons[0]
  const ago24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

  const { data: existing, error: existingError } = await admin
    .from('user_coupons')
    .select('id, used_at, coupon_id, voucher_code')
    .eq('user_id', user.id)
    .eq('offer_id', offerId)
    .gte('used_at', ago24h)
    .order('used_at', { ascending: false })
    .limit(1)
  if (existingError) {
    console.error('Existing claim lookup failed:', existingError.message)
    return NextResponse.json({ error: 'Could not check your existing claims.' }, { status: 500 })
  }

  if (existing?.length) {
    let voucherCode = existing[0].voucher_code
    if (!voucherCode) {
      try {
        voucherCode = await assignVoucherCode(admin, existing[0].id)
      } catch (error) {
        console.error('Existing claim voucher code could not be assigned:', error)
        return NextResponse.json({ error: 'Could not load your voucher code. Please try again.' }, { status: 500 })
      }
    }
    return NextResponse.json({
      claimed: true,
      already_claimed: true,
      voucher_code: voucherCode,
      claimed_at: existing[0].used_at,
      message: 'You already claimed this voucher today. Show this code at checkout.',
    })
  }

  const { count: todayCount, error: countError } = await admin
    .from('user_coupons')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .gte('used_at', ago24h)
  if (countError) {
    console.error('Daily claim count lookup failed:', countError.message)
    return NextResponse.json({ error: 'Could not check your daily claim limit.' }, { status: 500 })
  }

  if ((todayCount ?? 0) >= 5) {
    return NextResponse.json(
      { error: 'Daily claim limit of 5 reached. Try again after 24 hours.' },
      { status: 422 }
    )
  }

  let redemption: { id: string; used_at: string; voucher_code: string | null } | null = null
  let insertError: { message: string; code?: string } | null = null
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = await admin.from('user_coupons')
      .insert({
        user_id: user.id,
        coupon_id: coupon.id,
        offer_id: offerId,
        voucher_code: mintVoucherCode(),
        // The terms this voucher keeps, whatever later happens to the offer.
        ...termsFromOffer(offer),
      })
      .select('id, used_at, voucher_code')
      .single()
    if (!result.error) {
      redemption = result.data
      break
    }
    insertError = result.error
    if (result.error.code !== '23505') break
  }

  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 400 })
  }
  if (!redemption?.voucher_code) return NextResponse.json({ error: 'Could not create a voucher code.' }, { status: 500 })

  return NextResponse.json({
    claimed: true,
    already_claimed: false,
    voucher_code: redemption.voucher_code,
    claimed_at: redemption.used_at,
    message: 'Voucher claimed. Show this code at checkout.',
  })
}
