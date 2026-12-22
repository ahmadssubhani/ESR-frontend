import { after, NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceApi } from '@/lib/api/workspace-api-auth'
import { sendOfferNotification } from '@/lib/push/send-offer-notification'
import { approvalForOwnerSave } from '@/lib/offer-approval'
import { derivedPrices, parseOfferInput } from '@/lib/offer-input'

type Params = { params: Promise<{ id: string }> }
type Workspace = Exclude<Awaited<ReturnType<typeof requireWorkspaceApi>>, { response: unknown }>

const CURRENT_FIELDS = 'id, restaurant_id, name, description, discount_percent, minimum_bill, maximum_saving, valid_from, valid_till, approval_state'

/** The offer only if it belongs to the signed-in owner's restaurant; 404 otherwise (no existence leak). */
async function findOwnOffer(auth: Workspace, id: string) {
  const { data } = await auth.db.from('offers').select(CURRENT_FIELDS).eq('id', id).eq('restaurant_id', auth.restaurantId).eq('is_esr_default', false).maybeSingle()
  return data
}

/** Push to followers, after the response, only for offers that are approved and live (checked inside). */
function notifyLater(id: string) {
  after(async () => {
    try {
      await sendOfferNotification(id)
    } catch (notificationError) {
      console.error(`Could not send notifications for offer ${id}:`, notificationError)
    }
  })
}

export async function PUT(request: NextRequest, { params }: Params) {
  const { id } = await params
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const current = await findOwnOffer(auth, id)
  if (!current) return NextResponse.json({ error: 'Offer not found.' }, { status: 404 })

  const parsed = parseOfferInput(await request.json().catch(() => null))
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const { offer: input } = parsed

  // Changing the name, terms, discount or dates of an approved (or rejected) offer sends it back
  // to an ESR admin. The service-role key bypasses the database trigger, so it is enforced here.
  const approval = approvalForOwnerSave(current, input)
  const { data: updated, error } = await auth.db
    .from('offers')
    .update({ ...input, ...derivedPrices(input), ...approval })
    .eq('id', id)
    .eq('restaurant_id', auth.restaurantId)
    .select('approval_state')
    .single()
  if (error) {
    console.error('Offer update failed:', error.message)
    return NextResponse.json({ error: 'Could not save the offer. Try again.' }, { status: 500 })
  }
  if (input.status === 'active') notifyLater(id)
  return NextResponse.json({
    message: approval ? 'Offer updated and sent to ESR for approval. It goes live again once approved.' : 'Offer updated.',
    approval_state: updated.approval_state,
  })
}

/** Pause or resume: `{ "status": "active" | "paused" }`. Does not change approval. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const { id } = await params
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const body: unknown = await request.json().catch(() => null)
  const status = body && typeof body === 'object' && 'status' in body ? body.status : null
  if (status !== 'active' && status !== 'paused') return NextResponse.json({ error: 'Invalid offer status.' }, { status: 400 })
  if (!(await findOwnOffer(auth, id))) return NextResponse.json({ error: 'Offer not found.' }, { status: 404 })

  const { error } = await auth.db.from('offers').update({ status }).eq('id', id).eq('restaurant_id', auth.restaurantId).eq('is_esr_default', false)
  if (error) return NextResponse.json({ error: 'Could not change the offer status.' }, { status: 500 })
  if (status === 'active') notifyLater(id)
  return NextResponse.json({ message: status === 'active' ? 'Offer resumed.' : 'Offer paused.' })
}

/** Deletes an offer that nobody has claimed yet. Claimed offers can only be paused, to keep diners' vouchers. */
export async function DELETE(_: NextRequest, { params }: Params) {
  const { id } = await params
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  if (!(await findOwnOffer(auth, id))) return NextResponse.json({ error: 'Offer not found.' }, { status: 404 })

  const [claims, legacyClaims] = await Promise.all([
    auth.db.from('user_coupons').select('id', { count: 'exact', head: true }).eq('offer_id', id),
    auth.db.from('claimed_vouchers').select('id', { count: 'exact', head: true }).eq('offer_id', id),
  ])
  if (claims.error || legacyClaims.error) return NextResponse.json({ error: 'Could not check this offer. Try again.' }, { status: 500 })
  if ((claims.count ?? 0) + (legacyClaims.count ?? 0) > 0) {
    return NextResponse.json({ error: 'Diners have already claimed this offer, so it cannot be deleted. Pause it instead.' }, { status: 409 })
  }

  const { data, error } = await auth.db.from('offers').delete().eq('id', id).eq('restaurant_id', auth.restaurantId).eq('is_esr_default', false).select('id').maybeSingle()
  if (error) {
    // A claim made between the check and the delete is protected by the user_coupons foreign key.
    const claimed = error.code === '23503'
    return NextResponse.json(
      { error: claimed ? 'Diners have already claimed this offer, so it cannot be deleted. Pause it instead.' : 'Could not delete the offer.' },
      { status: claimed ? 409 : 500 }
    )
  }
  if (!data) return NextResponse.json({ error: 'Offer not found.' }, { status: 404 })
  return NextResponse.json({ message: 'Offer deleted.' })
}
