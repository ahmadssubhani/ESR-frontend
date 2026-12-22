import 'server-only'
import { NextResponse } from 'next/server'
import { createClient, getApiUser } from '@/lib/supabase/server'

/** For API routes: resolves the signed-in restaurant owner or returns a JSON error response. */
export async function requireWorkspaceApi() {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return { response: NextResponse.json({ error: 'Sign in required.' }, { status: 401 }) }
  const { data: profile } = await supabase.from('profiles').select('role, restaurant_id, status').eq('id', user.id).single()
  if (!profile || !['owner', 'restaurant'].includes(profile.role) || !profile.restaurant_id || profile.status === 'suspended') {
    return { response: NextResponse.json({ error: 'Restaurant workspace access required.' }, { status: 403 }) }
  }
  return { supabase, user, restaurantId: profile.restaurant_id as string }
}
