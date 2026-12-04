import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient, createClient, getApiUser } from '@/lib/supabase/server'

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  const { data: profile } = await supabase.from('profiles').select('role, restaurant_id, status').eq('id', user.id).single()
  if (!profile || !['admin', 'restaurant'].includes(profile.role) || profile.status === 'suspended') {
    return NextResponse.json({ error: 'Workspace access required.' }, { status: 403 })
  }
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid response.' }, { status: 400 })
  const { review_id, response } = body as { review_id?: unknown; response?: unknown }
  if (typeof review_id !== 'string' || typeof response !== 'string' || !response.trim() || response.trim().length > 2000) {
    return NextResponse.json({ error: 'Write a response up to 2,000 characters.' }, { status: 400 })
  }
  const admin = await createAdminClient()
  const { data: review } = await admin.from('reviews').select('id, restaurant_id').eq('id', review_id).maybeSingle()
  if (!review) return NextResponse.json({ error: 'Review not found.' }, { status: 404 })
  if (profile.role === 'restaurant' && review.restaurant_id !== profile.restaurant_id) {
    return NextResponse.json({ error: 'You can only respond to reviews for your restaurant.' }, { status: 403 })
  }
  const { error } = await admin.from('review_responses').upsert({
    review_id,
    restaurant_id: review.restaurant_id,
    responder_id: user.id,
    response: response.trim(),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'review_id' })
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ message: 'Your response has been published.' })
}
