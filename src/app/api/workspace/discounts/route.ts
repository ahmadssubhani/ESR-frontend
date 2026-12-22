import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceApi } from '@/lib/api/workspace-api-auth'
import { parsePaging } from '@/lib/api/query'

/** Voucher claims for the owner's restaurant, newest first. Optional ?status=issued|verified. */
export async function GET(request: NextRequest) {
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const { searchParams } = new URL(request.url)
  const { limit, offset } = parsePaging(searchParams, 50)
  const rawStatus = searchParams.get('status')
  if (rawStatus && rawStatus !== 'issued' && rawStatus !== 'verified') {
    return NextResponse.json({ error: 'status must be issued or verified.' }, { status: 400 })
  }
  const status = rawStatus as 'issued' | 'verified' | null

  const { data: offers, error: offersError } = await auth.supabase.from('offers').select('id').eq('restaurant_id', auth.restaurantId)
  if (offersError) return NextResponse.json({ error: offersError.message }, { status: 500 })
  const offerIds = (offers || []).map((offer) => offer.id)
  if (!offerIds.length) return NextResponse.json([])

  let query = auth.supabase
    .from('user_coupons')
    .select('id, voucher_code, status, bill_amount, saving_amount, used_at, verified_at, profiles!user_coupons_user_id_fkey(full_name), offers(id, name)')
    .in('offer_id', offerIds)
  if (status) query = query.eq('status', status)
  const { data, error } = await query.order('used_at', { ascending: false }).range(offset, offset + limit - 1)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data || [])
}
