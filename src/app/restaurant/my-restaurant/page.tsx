import RestaurantWorkspaceForm from '@/components/workspace/RestaurantWorkspaceForm'
import { getRestaurantWorkspaceContext } from '@/lib/workspace-auth'
import { redirect } from 'next/navigation'

export default async function MyRestaurantPage() {
  const ctx = await getRestaurantWorkspaceContext()

  const [{ data: restaurant }, { data: images }] = await Promise.all([
    ctx.supabase.from('restaurants').select('*').eq('id', ctx.restaurantId).single(),
    ctx.supabase
      .from('restaurant_images')
      .select('id, image_url, storage_path, cover, sort_order')
      .eq('restaurant_id', ctx.restaurantId)
      .order('sort_order'),
  ])
  if (!restaurant) redirect('/auth/login?role=restaurant')

  return (
    <RestaurantWorkspaceForm
      restaurant={restaurant}
      images={images || []}
      readOnlyToggle
      headingEyebrow="RESTAURANT DETAILS"
      headingTitle={restaurant.name}
    />
  )
}
