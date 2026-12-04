import { WorkspaceHeading, WorkspaceTable, type WorkspaceRow } from '@/components/workspace/WorkspaceUI'
import { getAdminWorkspaceContext } from '@/lib/workspace-auth'
import { PREVIEW_RESTAURANTS } from '@/lib/workspace-preview'

export default async function RestaurantsPage() {
  const ctx = await getAdminWorkspaceContext()

  const restaurants =
    ctx.mode === 'preview'
      ? PREVIEW_RESTAURANTS.map((r) => ({
          id: r.id,
          name: r.name,
          city: r.city,
          area: r.area,
          category_names: r.category_names,
          categories: null as { name: string } | null,
          is_active: r.is_active,
        }))
      : (
          await ctx.supabase
            .from('restaurants')
            .select('id, name, city, area, category_names, categories(name), is_active')
            .order('created_at', { ascending: false })
            .limit(1000)
        ).data || []

  const rows: WorkspaceRow[] = restaurants.map((restaurant) => ({
    id: restaurant.id,
    restaurant: restaurant.name,
    location: [restaurant.city, restaurant.area].filter(Boolean).join(' / ') || '—',
    category: restaurant.category_names?.join(', ') || restaurant.categories?.name || '—',
    status: restaurant.is_active ? 'Active' : 'Paused',
    _actions: [
      { label: 'Edit', ariaLabel: `Edit ${restaurant.name}`, href: `/admin/restaurants/${restaurant.id}` },
      { label: 'View', ariaLabel: `View ${restaurant.name}`, href: `/admin/restaurants/${restaurant.id}/view` },
    ],
  }))

  return (
    <div>
      <WorkspaceHeading eyebrow="YOUR PARTNER NETWORK" title="Restaurants" action={{ label: '+ Add restaurant', href: '/admin/restaurants/new' }} />
      <WorkspaceTable
        rows={rows}
        label="Restaurants"
        columns={[
          { key: 'restaurant', label: 'Restaurant', minWidth: 170 },
          { key: 'location', label: 'City / Area', minWidth: 170 },
          { key: 'category', label: 'Category', minWidth: 150 },
          { key: 'status', label: 'Status', nowrap: true },
          { key: '_actions', label: 'Actions', minWidth: 175, actions: true },
        ]}
      />
    </div>
  )
}
