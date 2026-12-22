import MenuManager from '@/components/restaurant/MenuManager'
import { WorkspaceError } from '@/components/workspace/WorkspaceUI'
import { getRestaurantWorkspaceContext } from '@/lib/workspace-auth'

export default async function RestaurantMenuPage() {
  const ctx = await getRestaurantWorkspaceContext()

  const { data: items, error } = await ctx.db
    .from('menu_items')
    .select('id, name, description, price, category, photo_url, available')
    .eq('restaurant_id', ctx.restaurantId)
    .order('created_at', { ascending: false })

  if (error) return <WorkspaceError title="Menu" message="Your menu could not be loaded. Refresh the page to try again." />
  return <MenuManager items={items || []} />
}
