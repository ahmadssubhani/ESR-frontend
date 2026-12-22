import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceApi } from '@/lib/api/workspace-api-auth'
import { PENDING_APPROVAL } from '@/lib/offer-approval'
import { derivedPrices, parseOfferInput } from '@/lib/offer-input'

/** All offers of the owner's restaurant, including paused and expired ones. */
export async function GET() {
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const { data, error } = await auth.db
    .from('offers')
    .select('id, restaurant_id, name, description, discount_percent, minimum_bill, maximum_saving, valid_from, valid_till, status, approval_status, approval_state, approval_note, reviewed_at, is_redeemable, is_bumper, image_url, created_at, updated_at')
    .eq('is_esr_default', false)
    .eq('restaurant_id', auth.restaurantId)
    .order('created_at', { ascending: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data || [])
}

export async function POST(request: NextRequest) {
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const body: unknown = await request.json().catch(() => null)
  if (body && typeof body === 'object' && 'restaurant_id' in body && body.restaurant_id && body.restaurant_id !== auth.restaurantId) {
    return NextResponse.json({ error: 'You can only manage offers for your restaurant.' }, { status: 403 })
  }
  const parsed = parseOfferInput(body)
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const { offer: input } = parsed

  const { data: offer, error } = await auth.db.from('offers').insert({
    restaurant_id: auth.restaurantId,
    ...input,
    ...derivedPrices(input),
    image_url: null,
    // New owner offers wait for an ESR admin; diners see them once approved.
    ...PENDING_APPROVAL,
    is_bumper: false,
    is_redeemable: true,
  }).select('id, approval_state').single()
  if (error) {
    console.error('Offer create failed:', error.message)
    return NextResponse.json({ error: 'Could not create the offer. Try again.' }, { status: 500 })
  }
  // Diners are notified (push) when an admin approves the offer, not now.
  return NextResponse.json({ ...offer, message: 'Offer sent to ESR for approval. It goes live once approved.' }, { status: 201 })
}
