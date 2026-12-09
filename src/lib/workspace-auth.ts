import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export async function getRestaurantWorkspaceContext() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login?role=restaurant')

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('role, restaurant_id, status, full_name')
    .eq('id', user.id)
    .single()
  if (error || !profile || !['restaurant', 'owner'].includes(profile.role) || !profile.restaurant_id) {
    redirect('/auth/login?role=restaurant')
  }
  if (profile.status === 'suspended') redirect('/auth/login?role=restaurant&error=suspended')

  return {
    supabase,
    userId: user.id,
    restaurantId: profile.restaurant_id,
    fullName: profile.full_name || 'Restaurant',
  }
}
