import { after, NextRequest, NextResponse } from 'next/server'
import { createAdminClient, createClient, getApiUser } from '@/lib/supabase/server'
import { sendOfferNotification } from '@/lib/push/send-offer-notification'

async function getWorkspaceUser() {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return { response: NextResponse.json({ error: 'Sign in required.' }, { status: 401 }) }
  const { data: profile } = await supabase.from('profiles').select('role, restaurant_id, status').eq('id', user.id).single()
  if (!profile || !['owner', 'restaurant'].includes(profile.role) || !profile.restaurant_id || profile.status === 'suspended') {
    return { response: NextResponse.json({ error: 'Workspace access required.' }, { status: 403 }) }
  }
  return { supabase, user, profile }
}

/** All offers of the owner's restaurant, including paused and expired ones. */
export async function GET() {
  const auth = await getWorkspaceUser()
  if ('response' in auth) return auth.response
  const { data, error } = await auth.supabase
    .from('offers')
    .select('id, restaurant_id, name, description, discount_percent, minimum_bill, maximum_saving, valid_from, valid_till, status, approval_status, is_redeemable, is_bumper, image_url, created_at, updated_at')
    .eq('restaurant_id', auth.profile.restaurant_id as string)
    .order('created_at', { ascending: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data || [])
}

export async function POST(request: NextRequest) {
  const auth = await getWorkspaceUser()
  if ('response' in auth) return auth.response
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid offer details.' }, { status: 400 })
  const data = body as Record<string, unknown>
  const restaurantId = auth.profile.restaurant_id
  if (typeof restaurantId !== 'string' || typeof data.name !== 'string' || !data.name.trim()) {
    return NextResponse.json({ error: 'Enter an offer name.' }, { status: 400 })
  }
  if (data.restaurant_id && data.restaurant_id !== auth.profile.restaurant_id) {
    return NextResponse.json({ error: 'You can only manage offers for your restaurant.' }, { status: 403 })
  }
  const admin = await createAdminClient()
  const { data: restaurant } = await admin.from('restaurants').select('id').eq('id', restaurantId).maybeSingle()
  if (!restaurant) return NextResponse.json({ error: 'Restaurant not found.' }, { status: 404 })
  const percent = Number(data.discount_percent)
  const minimum = Number(data.minimum_bill || 0)
  const maximum = data.maximum_saving === '' || data.maximum_saving == null ? null : Number(data.maximum_saving)
  if (!Number.isFinite(percent) || percent <= 0 || percent > 100 || !Number.isFinite(minimum) || minimum < 0 || (maximum !== null && (!Number.isFinite(maximum) || maximum < 0))) {
    return NextResponse.json({ error: 'Enter a valid discount, minimum bill and maximum saving.' }, { status: 400 })
  }
  const validFrom = typeof data.valid_from === 'string' ? data.valid_from : ''
  const validTill = typeof data.valid_till === 'string' ? data.valid_till : ''
  if (!validFrom || !validTill || new Date(validFrom) >= new Date(validTill)) {
    return NextResponse.json({ error: 'Choose a valid offer period.' }, { status: 400 })
  }
  const status = data.status === 'paused' ? 'paused' : 'active'
  const { data: offer, error } = await admin.from('offers').insert({
    restaurant_id: restaurantId,
    name: data.name.trim(),
    description: typeof data.description === 'string' ? data.description.trim() : '',
    discount_percent: percent,
    minimum_bill: minimum,
    maximum_saving: maximum,
    original_price: minimum,
    discounted_price: Math.max(0, minimum * (1 - percent / 100)),
    image_url: null,
    valid_from: validFrom,
    valid_till: validTill,
    approval_status: true,
    is_bumper: false,
    is_redeemable: true,
    status,
  }).select('id').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  if (status === 'active') {
    after(async () => {
      try {
        await sendOfferNotification(offer.id)
      } catch (notificationError) {
        console.error(`Could not send notifications for offer ${offer.id}:`, notificationError)
      }
    })
  }
  return NextResponse.json(offer, { status: 201 })
}
