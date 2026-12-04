import MenuManager from '@/components/restaurant/MenuManager'
import { getRestaurantWorkspaceContext } from '@/lib/workspace-auth'

export default async function RestaurantMenuPage() {
  const ctx = await getRestaurantWorkspaceContext()

  if (ctx.mode === 'preview') {
    return <MenuManager restaurantId={ctx.restaurantId} items={[]} previewMode />
  }

  const { data: items } = await ctx.supabase
    .from('menu_items')
    .select('id, name, description, price, category, photo_url, available')
    .eq('restaurant_id', ctx.restaurantId)
    .order('created_at', { ascending: false })

  return <MenuManager restaurantId={ctx.restaurantId} items={items || []} />
}
