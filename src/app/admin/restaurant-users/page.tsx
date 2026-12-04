import RestaurantUsersWorkspace from '@/components/admin/RestaurantUsersWorkspace'
import { getAdminWorkspaceContext } from '@/lib/workspace-auth'
import { PREVIEW_RESTAURANT_USERS, PREVIEW_RESTAURANTS } from '@/lib/workspace-preview'

export default async function RestaurantUsersPage() {
  const ctx = await getAdminWorkspaceContext()

  if (ctx.mode === 'preview') {
    return (
      <RestaurantUsersWorkspace
        users={PREVIEW_RESTAURANT_USERS}
        restaurants={PREVIEW_RESTAURANTS.map((r) => ({ id: r.id, name: r.name }))}
        previewMode
      />
    )
  }

  const [{ data: profiles }, { data: restaurants }] = await Promise.all([
    ctx.supabase.from('profiles').select('id, full_name, email, restaurant_id, status').eq('role', 'restaurant').order('created_at', { ascending: false }),
    ctx.supabase.from('restaurants').select('id, name').order('name'),
  ])
  const restaurantOptions = restaurants || []
  const names = new Map(restaurantOptions.map((item) => [item.id, item.name]))
  const users = (profiles || []).map((profile) => ({
    id: profile.id,
    full_name: profile.full_name,
    email: profile.email,
    restaurant_id: profile.restaurant_id,
    restaurant_name: profile.restaurant_id ? names.get(profile.restaurant_id) || '' : '',
    status: profile.status,
  }))
  return <RestaurantUsersWorkspace users={users} restaurants={restaurantOptions} />
}
