import { after, NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient , getApiUser } from '@/lib/supabase/server'
import { sendOfferNotification } from '@/lib/push/send-offer-notification'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)

  const { data: offer, error } = await supabase
    .from('offers')
    .select(`*, restaurants(*, categories(name)), reviews(*, profiles!reviews_user_id_fkey(full_name, image_url), review_images(image_url)), coupons(id, code, active)`)
    .eq('id', id)
    .eq('approval_status', true)
    .eq('status', 'active')
    .single()

  if (error) return NextResponse.json({ error: 'Offer not found' }, { status: 404 })

  // Compute is_redeemable for authenticated user
  let is_redeemable = offer.is_redeemable && !offer.is_bumper
  let can_review = !offer.is_bumper
  if (user && is_redeemable) {
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const { count: todayCount } = await supabase
      .from('user_coupons')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('used_at', twentyFourHoursAgo)

    const { count: offerCount } = await supabase
      .from('user_coupons')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('offer_id', id)
      .gte('used_at', twentyFourHoursAgo)

    if ((todayCount ?? 0) >= 5 || (offerCount ?? 0) > 0) {
      is_redeemable = false
    }

    const { count: reviewCount } = await supabase
      .from('reviews')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('offer_id', id)

    if ((reviewCount ?? 0) > 0) can_review = false
  }

  const ratings = offer.reviews
    .map((r) => r.rating_overall)
    .filter((n): n is number => n != null)
  const avg_rating = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null

  return NextResponse.json({ ...offer, is_redeemable, can_review, avg_rating })
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase.from('profiles').select('role, restaurant_id, status').eq('id', user.id).single()
  if (!profile || !['owner', 'restaurant'].includes(profile.role) || !profile.restaurant_id || profile.status === 'suspended') {
    return NextResponse.json({ error: 'Workspace access required.' }, { status: 403 })
  }
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid offer details.' }, { status: 400 })
  const adminClient = await createAdminClient()
  const { data: existing } = await adminClient.from('offers').select('restaurant_id').eq('id', id).maybeSingle()
  if (!existing) return NextResponse.json({ error: 'Offer not found.' }, { status: 404 })
  if (existing.restaurant_id !== profile.restaurant_id) {
    return NextResponse.json({ error: 'You can only manage your own offers.' }, { status: 403 })
  }
  const details = body as Record<string, unknown>
  const { data, error } = await adminClient
    .from('offers')
    .update({
      name: typeof details.name === 'string' ? details.name.trim() : undefined,
      description: typeof details.description === 'string' ? details.description : undefined,
      original_price: typeof details.original_price === 'number' ? details.original_price : undefined,
      discounted_price: typeof details.discounted_price === 'number' ? details.discounted_price : undefined,
      discount_percent: typeof details.discount_percent === 'number' ? details.discount_percent : undefined,
      minimum_bill: typeof details.minimum_bill === 'number' ? details.minimum_bill : undefined,
      maximum_saving: typeof details.maximum_saving === 'number' ? details.maximum_saving : undefined,
      valid_from: typeof details.valid_from === 'string' ? details.valid_from : undefined,
      valid_till: typeof details.valid_till === 'string' ? details.valid_till : undefined,
      status: details.status === 'paused' || details.status === 'active' ? details.status : undefined,
      is_redeemable: typeof details.is_redeemable === 'boolean' ? details.is_redeemable : undefined,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  if (details.status === 'active') {
    after(async () => {
      try {
        await sendOfferNotification(id)
      } catch (notificationError) {
        console.error(`Could not send notifications for offer ${id}:`, notificationError)
      }
    })
  }
  return NextResponse.json(data)
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase.from('profiles').select('role, restaurant_id, status').eq('id', user.id).single()
  if (!profile || !['owner', 'restaurant'].includes(profile.role) || !profile.restaurant_id || profile.status === 'suspended') {
    return NextResponse.json({ error: 'Workspace access required.' }, { status: 403 })
  }
  const adminClient = await createAdminClient()
  const { data: offer } = await adminClient.from('offers').select('restaurant_id').eq('id', id).maybeSingle()
  if (!offer) return NextResponse.json({ error: 'Offer not found.' }, { status: 404 })
  if (offer.restaurant_id !== profile.restaurant_id) return NextResponse.json({ error: 'You can only manage your own offers.' }, { status: 403 })
  const { error } = await adminClient.from('offers').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ message: 'Deleted' })
}
