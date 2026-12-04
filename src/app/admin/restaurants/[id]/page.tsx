import { notFound } from 'next/navigation'
import RestaurantWorkspaceForm from '@/components/workspace/RestaurantWorkspaceForm'
import { getAdminWorkspaceContext } from '@/lib/workspace-auth'
import { PREVIEW_RESTAURANTS } from '@/lib/workspace-preview'

export default async function EditRestaurantPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getAdminWorkspaceContext()

  if (ctx.mode === 'preview') {
    const preview = PREVIEW_RESTAURANTS.find((item) => item.id === id)
    if (!preview) notFound()
    const images = preview.image_url
      ? [{ id: `${preview.id}-img-1`, image_url: preview.image_url, storage_path: null, cover: true, sort_order: 0 }]
      : []
    return (
      <RestaurantWorkspaceForm
        restaurant={preview}
        images={images}
        headingEyebrow="YOUR PARTNER NETWORK"
        headingTitle="Edit restaurant"
        previewMode
      />
    )
  }

  const [{ data: restaurant }, { data: images }] = await Promise.all([
    ctx.supabase.from('restaurants').select('*').eq('id', id).single(),
    ctx.supabase.from('restaurant_images').select('id, image_url, storage_path, cover, sort_order').eq('restaurant_id', id).order('sort_order'),
  ])

  if (!restaurant) notFound()

  return (
    <RestaurantWorkspaceForm
      restaurant={restaurant}
      images={images || []}
      headingEyebrow="YOUR PARTNER NETWORK"
      headingTitle="Edit restaurant"
    />
  )
}
