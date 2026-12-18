import { after, NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient, getApiUser } from '@/lib/supabase/server'
import { sendOfferNotification } from '@/lib/push/send-offer-notification'

export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { searchParams } = new URL(request.url)
  const limit = parseInt(searchParams.get('limit') || '20')
  const offset = parseInt(searchParams.get('offset') || '0')
  const search = searchParams.get('search')

  let query = supabase
    .from('offers')
    .select(`*, restaurants!inner(id, name, lat, lng, cover_url, logo_url, is_featured, categories(name)), reviews(rating_overall)`)
    .eq('approval_status', true)
    .eq('status', 'active')
    .eq('is_redeemable', true)
    .eq('is_bumper', false)
    .eq('restaurants.is_active', true)

  if (search) {
    query = query.or(`name.ilike.%${search}%,restaurants.name.ilike.%${search}%`)
  }

  const { data, error } = await query.range(offset, offset + limit - 1).order('created_at', { ascending: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase.from('profiles').select('role, restaurant_id, status').eq('id', user.id).single()
  const body = await request.json()
  if (!profile || !['owner', 'restaurant'].includes(profile.role) || !profile.restaurant_id || profile.status === 'suspended') {
    return NextResponse.json({ error: 'Workspace access required.' }, { status: 403 })
  }
  if (body.restaurant_id && body.restaurant_id !== profile.restaurant_id) {
    return NextResponse.json({ error: 'You can only create offers for your restaurant.' }, { status: 403 })
  }
  const adminClient = await createAdminClient()
  const { data, error } = await adminClient
    .from('offers')
    .insert({
      ...body,
      restaurant_id: profile.restaurant_id,
      approval_status: true,
      status: body.status === 'paused' ? 'paused' : 'active',
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  if (data.status === 'active' && data.approval_status) {
    after(async () => {
      try {
        await sendOfferNotification(data.id)
      } catch (notificationError) {
        console.error(`Could not send notifications for offer ${data.id}:`, notificationError)
      }
    })
  }
  return NextResponse.json(data, { status: 201 })
}
