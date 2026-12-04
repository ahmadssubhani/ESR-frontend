import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { PREVIEW_RESTAURANT, WORKSPACE_PREVIEW_COOKIE } from '@/lib/workspace-preview'

export type AdminSessionContext =
  | { mode: 'live'; supabase: Awaited<ReturnType<typeof createClient>>; userId: string; fullName: string }
  | { mode: 'preview'; fullName: string }

export type RestaurantSessionContext =
  | { mode: 'live'; supabase: Awaited<ReturnType<typeof createClient>>; userId: string; restaurantId: string; fullName: string }
  | { mode: 'preview'; restaurantId: string; fullName: string }

export async function getAdminWorkspaceContext(): Promise<AdminSessionContext> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    const previewRole = (await cookies()).get(WORKSPACE_PREVIEW_COOKIE)?.value
    if (previewRole === 'admin') {
      return { mode: 'preview', fullName: 'ESR' }
    }
    redirect('/business')
  }
  const { data: profile } = await supabase
    .from('profiles')
    .select('role, full_name')
    .eq('id', user.id)
    .single()
  if (profile?.role !== 'admin') redirect('/business')
  return {
    mode: 'live',
    supabase,
    userId: user.id,
    fullName: profile.full_name || 'Admin',
  }
}

export async function getRestaurantWorkspaceContext(): Promise<RestaurantSessionContext> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    const previewRole = (await cookies()).get(WORKSPACE_PREVIEW_COOKIE)?.value
    if (previewRole === 'restaurant') {
      return {
        mode: 'preview',
        restaurantId: PREVIEW_RESTAURANT.id,
        fullName: PREVIEW_RESTAURANT.name,
      }
    }
    redirect('/business')
  }
  const { data: profile } = await supabase
    .from('profiles')
    .select('role, restaurant_id, status, full_name')
    .eq('id', user.id)
    .single()
  if (profile?.role === 'admin') redirect('/admin/dashboard')
  if (!profile || profile.role !== 'restaurant' || !profile.restaurant_id) redirect('/business')
  if (profile.status === 'suspended') redirect('/business?error=suspended')
  return {
    mode: 'live',
    supabase,
    userId: user.id,
    restaurantId: profile.restaurant_id,
    fullName: profile.full_name || 'Restaurant',
  }
}
