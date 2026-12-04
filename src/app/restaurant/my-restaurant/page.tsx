import RestaurantWorkspaceForm from '@/components/workspace/RestaurantWorkspaceForm'
import { getRestaurantWorkspaceContext } from '@/lib/workspace-auth'
import { PREVIEW_RESTAURANT } from '@/lib/workspace-preview'
import { redirect } from 'next/navigation'

export default async function MyRestaurantPage() {
  const ctx = await getRestaurantWorkspaceContext()

  if (ctx.mode === 'preview') {
    const images = PREVIEW_RESTAURANT.image_url
      ? [{ id: 'preview-img-1', image_url: PREVIEW_RESTAURANT.image_url, storage_path: null, cover: true, sort_order: 0 }]
      : []
    return (
      <RestaurantWorkspaceForm
        restaurant={PREVIEW_RESTAURANT}
        images={images}
        readOnlyToggle
        headingEyebrow="RESTAURANT DETAILS"
        headingTitle={PREVIEW_RESTAURANT.name}
        previewMode
      />
    )
  }

  const [{ data: restaurant }, { data: images }] = await Promise.all([
    ctx.supabase.from('restaurants').select('*').eq('id', ctx.restaurantId).single(),
    ctx.supabase
      .from('restaurant_images')
      .select('id, image_url, storage_path, cover, sort_order')
      .eq('restaurant_id', ctx.restaurantId)
      .order('sort_order'),
  ])
  if (!restaurant) redirect('/business')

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
