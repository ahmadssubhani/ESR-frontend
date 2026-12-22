import { after, NextRequest, NextResponse } from 'next/server'
import { createAdminClient, createClient, getApiUser } from '@/lib/supabase/server'
import { sendOfferNotification } from '@/lib/push/send-offer-notification'
import { approvalForOwnerSave } from '@/lib/offer-approval'

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  const { data: profile } = await supabase.from('profiles').select('role, restaurant_id, status').eq('id', user.id).single()
  if (!profile || !['owner', 'restaurant'].includes(profile.role) || !profile.restaurant_id || profile.status === 'suspended') {
    return NextResponse.json({ error: 'Workspace access required.' }, { status: 403 })
  }
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid offer details.' }, { status: 400 })
  const data = body as Record<string, unknown>
  const admin = await createAdminClient()
  const { data: current } = await admin
    .from('offers')
    .select('id, restaurant_id, name, description, discount_percent, minimum_bill, maximum_saving, valid_from, valid_till, approval_state')
    .eq('id', id)
    .maybeSingle()
  if (!current) return NextResponse.json({ error: 'Offer not found.' }, { status: 404 })
  const restaurantId = profile.restaurant_id
  if (current.restaurant_id !== profile.restaurant_id) {
    return NextResponse.json({ error: 'You can only manage offers for your restaurant.' }, { status: 403 })
  }
  const percent = Number(data.discount_percent)
  const minimum = Number(data.minimum_bill || 0)
  const maximum = data.maximum_saving === '' || data.maximum_saving == null ? null : Number(data.maximum_saving)
  const validFrom = typeof data.valid_from === 'string' ? data.valid_from : ''
  const validTill = typeof data.valid_till === 'string' ? data.valid_till : ''
  if (typeof data.name !== 'string' || !data.name.trim() || !Number.isFinite(percent) || percent <= 0 || percent > 100 ||
    !Number.isFinite(minimum) || minimum < 0 || (maximum !== null && (!Number.isFinite(maximum) || maximum < 0)) ||
    !validFrom || !validTill || new Date(validFrom) >= new Date(validTill)) {
    return NextResponse.json({ error: 'Enter valid offer details and a valid offer period.' }, { status: 400 })
  }
  const description = typeof data.description === 'string' ? data.description.trim() : ''
  // Changing the name, terms, discount or dates of an approved (or rejected) offer sends it back
  // to an ESR admin. The service-role key bypasses the database trigger, so it is enforced here.
  const approval = approvalForOwnerSave(current, {
    name: data.name,
    description,
    discount_percent: percent,
    minimum_bill: minimum,
    maximum_saving: maximum,
    valid_from: validFrom,
    valid_till: validTill,
  })
  const { data: updated, error } = await admin.from('offers').update({
    restaurant_id: restaurantId,
    name: data.name.trim(),
    description,
    discount_percent: percent,
    minimum_bill: minimum,
    maximum_saving: maximum,
    original_price: minimum,
    discounted_price: Math.max(0, minimum * (1 - percent / 100)),
    valid_from: validFrom,
    valid_till: validTill,
    status: data.status === 'paused' ? 'paused' : 'active',
    ...approval,
  }).eq('id', id).select('approval_state').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  if (data.status !== 'paused') {
    after(async () => {
      try {
        await sendOfferNotification(id)
      } catch (notificationError) {
        console.error(`Could not send notifications for offer ${id}:`, notificationError)
      }
    })
  }
  return NextResponse.json({
    message: approval ? 'Offer updated and sent to ESR for approval.' : 'Offer updated.',
    approval_state: updated?.approval_state,
  })
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  const { data: profile } = await supabase.from('profiles').select('role, restaurant_id, status').eq('id', user.id).single()
  if (!profile || !['owner', 'restaurant'].includes(profile.role) || !profile.restaurant_id || profile.status === 'suspended') {
    return NextResponse.json({ error: 'Workspace access required.' }, { status: 403 })
  }
  const body: unknown = await request.json().catch(() => null)
  const status = body && typeof body === 'object' && 'status' in body ? body.status : null
  if (status !== 'active' && status !== 'paused') return NextResponse.json({ error: 'Invalid offer status.' }, { status: 400 })
  const admin = await createAdminClient()
  const { data: offer } = await admin.from('offers').select('id, restaurant_id').eq('id', id).maybeSingle()
  if (!offer) return NextResponse.json({ error: 'Offer not found.' }, { status: 404 })
  if (offer.restaurant_id !== profile.restaurant_id) return NextResponse.json({ error: 'You can only manage your own offers.' }, { status: 403 })
  const { error } = await admin.from('offers').update({ status }).eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  if (status === 'active') {
    after(async () => {
      try {
        await sendOfferNotification(id)
      } catch (notificationError) {
        console.error(`Could not send notifications for offer ${id}:`, notificationError)
      }
    })
  }
  return NextResponse.json({ message: 'Offer status updated.' })
}
