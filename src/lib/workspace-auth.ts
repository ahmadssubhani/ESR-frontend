import 'server-only'
import { redirect } from 'next/navigation'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { isWorkspaceRole } from '@/lib/workspace-roles'

/**
 * For Restaurant Portal pages. `db` is a service-role client: every query made with it
 * must be scoped to `restaurantId`, which comes from the signed-in owner's own profile.
 */
export async function getRestaurantWorkspaceContext() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login?role=restaurant')

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('role, restaurant_id, status, full_name')
    .eq('id', user.id)
    .single()
  if (error || !profile || !isWorkspaceRole(profile.role) || !profile.restaurant_id) {
    redirect('/auth/login?role=restaurant')
  }
  if (profile.status === 'suspended') redirect('/auth/login?role=restaurant&error=suspended')

  return {
    supabase,
    db: createServiceClient(),
    userId: user.id,
    restaurantId: profile.restaurant_id,
    fullName: profile.full_name || 'Restaurant',
  }
}
