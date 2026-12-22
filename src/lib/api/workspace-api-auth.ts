import 'server-only'
import { NextResponse } from 'next/server'
import { createClient, createServiceClient, getApiUser } from '@/lib/supabase/server'
import { canUseWorkspace } from '@/lib/workspace-roles'

/**
 * For API routes: resolves the signed-in restaurant owner or returns a JSON error response.
 * `db` is a service-role client. Every query made with it must be scoped to `restaurantId`;
 * the database policies only let owners read, so all owner writes go through these routes.
 */
export async function requireWorkspaceApi() {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return { response: NextResponse.json({ error: 'Sign in required.' }, { status: 401 }) }
  const { data: profile } = await supabase.from('profiles').select('role, restaurant_id, status').eq('id', user.id).single()
  if (!canUseWorkspace(profile)) {
    return { response: NextResponse.json({ error: 'Restaurant workspace access required.' }, { status: 403 }) }
  }
  return { supabase, db: createServiceClient(), user, restaurantId: profile.restaurant_id }
}
