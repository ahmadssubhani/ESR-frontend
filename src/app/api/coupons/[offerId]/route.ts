import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient, getApiUser } from '@/lib/supabase/server'

export async function GET(_: NextRequest, { params }: { params: Promise<{ offerId: string }> }) {
  const { offerId } = await params
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabase
    .from('coupons')
    .select('*')
    .eq('offer_id', offerId)
    .eq('active', true)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ offerId: string }> }) {
  const { offerId } = await params
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role, restaurant_id, status')
    .eq('id', user.id)
    .maybeSingle()
  if (profileError) return NextResponse.json({ error: 'Could not verify restaurant access.' }, { status: 500 })
  if (!profile || !['owner', 'restaurant'].includes(profile.role) || !profile.restaurant_id || profile.status === 'suspended') {
    return NextResponse.json({ error: 'Restaurant workspace access required.' }, { status: 403 })
  }

  const adminClient = await createAdminClient()
  const { data: offer, error: offerError } = await adminClient
    .from('offers')
    .select('restaurant_id')
    .eq('id', offerId)
    .maybeSingle()
  if (offerError) return NextResponse.json({ error: 'Could not verify offer ownership.' }, { status: 500 })
  if (!offer || offer.restaurant_id !== profile.restaurant_id) {
    return NextResponse.json({ error: 'You can only add coupons to your own offers.' }, { status: 403 })
  }

  const body = await request.json()
  const { data, error } = await adminClient
    .from('coupons')
    .insert({ ...body, offer_id: offerId })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json(data, { status: 201 })
}
